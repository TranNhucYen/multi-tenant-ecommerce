import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  type ShipmentStatu,
  type ShippingCarrier,
} from '../generated/prisma/client';
import { groupBaseQuantities } from '../orders/order-stock';
import { assertOrderLock, writeOrderStatus } from '../orders/order-state';
import { PrismaService } from '../prisma/prisma.service';
import { assertActiveStore, lockStoreStatus } from '../stores/assert-active-store';
import type {
  CreateShipmentDto,
  CreateShippingCarrierDto,
  RecordShipmentReturnInspectionDto,
  UpdateShipmentStatusDto,
  UpdateShippingCarrierDto,
} from './dto/shipping.dto';
import {
  isReturnInspectionNote,
  readReturnInspection,
  writeReturnInspectionNote,
} from './shipment-return-inspection';
import { SELF_DELIVERY_NAME } from './shipping.constants';

const shipmentInclude = {
  shippingCarriers: { select: { name: true, trackingUrlTemplate: true } },
  shipmentEvents: { orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }] },
  orders: { select: { shippingFee: true, status: true } },
} satisfies Prisma.ShipmentInclude;

type ShipmentDetail = Prisma.ShipmentGetPayload<{
  include: typeof shipmentInclude;
}>;

const shipmentTransitions: Record<ShipmentStatu, readonly ShipmentStatu[]> = {
  pending: ['picked_up', 'failed'],
  picked_up: ['in_transit', 'failed', 'returned'],
  in_transit: ['delivered', 'failed', 'returned'],
  failed: ['returned'],
  returned: [],
  delivered: [],
};

@Injectable()
export class ShippingService {
  constructor(private readonly prisma: PrismaService) {}

  async listCarriers(storeId: bigint) {
    const carriers = await this.prisma.shippingCarrier.findMany({
      where: { storeId },
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }, { id: 'asc' }],
    });
    return carriers.map(toCarrierResponse);
  }

  async createCarrier(storeId: bigint, data: CreateShippingCarrierDto) {
    assertSelfDeliveryTemplate(data.name, data.trackingUrlTemplate);
    return this.prisma.$transaction(async (tx) => {
      await assertActiveStore(tx, storeId);
      return toCarrierResponse(
        await tx.shippingCarrier.create({ data: { ...data, storeId } }),
      );
    });
  }

  async updateCarrier(
    storeId: bigint,
    carrierId: bigint,
    data: UpdateShippingCarrierDto,
  ) {
    return this.prisma.$transaction(
      async (tx) => {
        await assertActiveStore(tx, storeId);
        const [carrier] = await tx.$queryRaw<
          { name: string; tracking_url_template: string | null }[]
        >`
        SELECT name, tracking_url_template FROM shipping_carriers
        WHERE id = ${carrierId} AND store_id = ${storeId} FOR UPDATE
      `;
        if (!carrier)
          throw new NotFoundException(
            'Shipping carrier not found in this store',
          );
        const trackingUrlTemplate =
          data.trackingUrlTemplate === undefined
            ? carrier.tracking_url_template
            : data.trackingUrlTemplate;
        assertSelfDeliveryTemplate(
          data.name ?? carrier.name,
          trackingUrlTemplate,
        );
        return toCarrierResponse(
          await tx.shippingCarrier.update({
            where: { id_storeId: { id: carrierId, storeId } },
            data: { ...data, updatedAt: new Date() },
          }),
        );
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }

  async listShipments(storeId: bigint, orderId: bigint) {
    const order = await this.prisma.order.findUnique({
      where: { id_storeId: { id: orderId, storeId } },
      select: {
        shipments: { include: shipmentInclude, orderBy: { id: 'desc' } },
      },
    });
    if (!order) throw new NotFoundException('Order not found in this store');
    return order.shipments.map(toShipmentResponse);
  }

  async createShipment(
    storeId: bigint,
    orderId: bigint,
    data: CreateShipmentDto,
  ) {
    return this.prisma.$transaction(
      async (tx) => {
        await assertActiveStore(tx, storeId);
        await assertOrderLock(tx, storeId, orderId);

        const [settings] = await tx.$queryRaw<{ shipping_enabled: boolean }[]>`
        SELECT shipping_enabled FROM store_settings WHERE store_id = ${storeId} FOR SHARE
      `;
        if (!settings) throw new NotFoundException('Store settings not found');
        if (!settings.shipping_enabled)
          throw new ConflictException('Shipping is disabled for this store');

        const order = await tx.order.findUniqueOrThrow({
          where: { id_storeId: { id: orderId, storeId } },
          select: { status: true, shippingAddress: true, totalAmount: true },
        });
        if (order.status !== 'confirmed' && order.status !== 'processing') {
          throw new ConflictException(
            'Only confirmed or processing orders can be shipped',
          );
        }
        if (!order.shippingAddress?.trim())
          throw new ConflictException('Order has no delivery address');

        const existing = await tx.shipment.findFirst({
          where: {
            storeId,
            orderId,
            status: { notIn: ['failed', 'returned'] },
          },
          select: { status: true },
        });
        if (existing) {
          throw new ConflictException(
            existing.status === 'delivered'
              ? 'Order has already been delivered'
              : 'Order already has an active shipment',
          );
        }

        const carrierId = BigInt(data.carrierId);
        const [carrier] = await tx.$queryRaw<{ is_active: boolean }[]>`
        SELECT is_active FROM shipping_carriers
        WHERE id = ${carrierId} AND store_id = ${storeId} FOR SHARE
      `;
        if (!carrier)
          throw new NotFoundException(
            'Shipping carrier not found in this store',
          );
        if (!carrier.is_active)
          throw new ConflictException('Shipping carrier is inactive');

        let codAmount = new Prisma.Decimal(0);
        if (data.collectOnDelivery) {
          const { _sum } = await tx.payment.aggregate({
            where: { orderId, storeId },
            _sum: { amount: true },
          });
          codAmount = Prisma.Decimal.max(
            0,
            order.totalAmount.sub(_sum.amount ?? 0),
          );
        }

        const shipment = await tx.shipment.create({
          data: {
            storeId,
            orderId,
            carrierId,
            trackingCode: data.trackingCode,
            status: 'pending',
            shippingFee: data.shippingCost,
            codAmount,
            note: data.note,
            shipmentEvents: { create: { status: 'pending' } },
          },
          include: shipmentInclude,
        });
        return toShipmentResponse(shipment);
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }

  async updateShipmentStatus(
    storeId: bigint,
    orderId: bigint,
    shipmentId: bigint,
    actorId: bigint,
    { status, note }: UpdateShipmentStatusDto,
  ) {
    return this.prisma.$transaction(
      async (tx) => {
        await lockStoreStatus(tx, storeId);
        // Match the order lock used by cancellation and shipment creation.
        await assertOrderLock(tx, storeId, orderId);
        const current = await lockShipment(tx, storeId, orderId, shipmentId);
        const where = { id_storeId: { id: shipmentId, storeId } };
        if (current.status === status) return toShipmentResponse(current);
        if (!shipmentTransitions[current.status].includes(status)) {
          throw new ConflictException('Invalid shipment status transition');
        }
        const orderStatus = current.orders.status;
        if (status === 'picked_up' && orderStatus === 'cancelled') {
          throw new ConflictException('A cancelled order cannot be dispatched');
        }

        const occurredAt = new Date();
        const shipment = await tx.shipment.update({
          where,
          data: {
            status,
            shippedAt:
              status === 'picked_up'
                ? (current.shippedAt ?? occurredAt)
                : undefined,
            deliveredAt: status === 'delivered' ? occurredAt : undefined,
            updatedAt: occurredAt,
            shipmentEvents: { create: { status, note, occurredAt } },
          },
          include: shipmentInclude,
        });
        if (
          status === 'delivered' &&
          (orderStatus === 'confirmed' || orderStatus === 'processing')
        ) {
          await writeOrderStatus(
            tx,
            { id: orderId, storeId },
            actorId,
            'completed',
            `Shipment ${shipmentId} delivered`,
          );
        }
        return toShipmentResponse(shipment);
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }

  async recordReturnInspection(
    storeId: bigint,
    orderId: bigint,
    shipmentId: bigint,
    actorId: bigint,
    data: RecordShipmentReturnInspectionDto,
  ) {
    return this.prisma.$transaction(
      async (tx) => {
        await lockStoreStatus(tx, storeId);
        await assertOrderLock(tx, storeId, orderId);
        const shipment = await lockShipment(tx, storeId, orderId, shipmentId);
        if (shipment.status !== 'failed' && shipment.status !== 'returned') {
          throw new ConflictException(
            'Only failed or returned shipments can be inspected',
          );
        }

        const items = [...data.items].sort((first, second) =>
          first.variantId.localeCompare(second.variantId),
        );
        const prior = shipment.shipmentEvents.find(({ note }) =>
          isReturnInspectionNote(note),
        );
        if (prior) {
          const recorded = readReturnInspection(prior.note);
          if (
            !recorded ||
            prior.note !==
              writeReturnInspectionNote({
                note: data.note,
                items,
                checkedBy: recorded.checkedBy,
              })
          ) {
            throw new ConflictException(
              'A return inspection has already been recorded for this shipment',
            );
          }
          return toShipmentResponse(shipment);
        }

        const orderItems = await tx.orderItem.findMany({
          where: { storeId, orderId },
          select: { variantId: true, baseQuantity: true },
        });
        const dispatched = groupBaseQuantities(orderItems);
        for (const item of items) {
          const expected = dispatched.get(BigInt(item.variantId));
          if (expected === undefined || item.receivedBaseQuantity > expected) {
            throw new BadRequestException(
              'Received quantity must match a variant and cannot exceed its order quantity',
            );
          }
        }

        const note = writeReturnInspectionNote({
          note: data.note,
          items,
          checkedBy: actorId.toString(),
        });
        return toShipmentResponse(
          await tx.shipment.update({
            where: { id_storeId: { id: shipmentId, storeId } },
            data: {
              updatedAt: new Date(),
              shipmentEvents: { create: { status: shipment.status, note } },
            },
            include: shipmentInclude,
          }),
        );
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }
}

async function lockShipment(
  tx: Prisma.TransactionClient,
  storeId: bigint,
  orderId: bigint,
  shipmentId: bigint,
) {
  const [locked] = await tx.$queryRaw<{ id: bigint }[]>`
    SELECT id FROM shipments
    WHERE id = ${shipmentId} AND store_id = ${storeId} AND order_id = ${orderId}
    FOR UPDATE
  `;
  if (!locked) throw new NotFoundException('Shipment not found for this order');
  return tx.shipment.findUniqueOrThrow({
    where: { id_storeId: { id: shipmentId, storeId } },
    include: shipmentInclude,
  });
}

function assertSelfDeliveryTemplate(
  name: string,
  trackingUrlTemplate?: string | null,
) {
  if (
    name.toLowerCase() === SELF_DELIVERY_NAME.toLowerCase() &&
    trackingUrlTemplate
  ) {
    throw new BadRequestException('Self-delivery does not use a tracking URL');
  }
}

function toCarrierResponse(carrier: ShippingCarrier) {
  return {
    ...carrier,
    id: carrier.id.toString(),
    storeId: carrier.storeId.toString(),
  };
}

function toShipmentResponse({
  orders,
  shippingCarriers,
  shipmentEvents,
  ...shipment
}: ShipmentDetail) {
  const inspectionEvent = shipmentEvents.find(({ note }) =>
    isReturnInspectionNote(note),
  );
  const inspection = readReturnInspection(inspectionEvent?.note ?? null);
  return {
    id: shipment.id.toString(),
    storeId: shipment.storeId.toString(),
    orderId: shipment.orderId.toString(),
    carrierId: shipment.carrierId.toString(),
    carrier: shippingCarriers,
    trackingCode: shipment.trackingCode,
    status: shipment.status,
    shippingCost: shipment.shippingFee.toString(),
    customerShippingFee: orders.shippingFee.toString(),
    codAmount: shipment.codAmount.toString(),
    note: shipment.note,
    shippedAt: shipment.shippedAt,
    deliveredAt: shipment.deliveredAt,
    createdAt: shipment.createdAt,
    updatedAt: shipment.updatedAt,
    returnInspection:
      inspection && inspectionEvent
        ? { ...inspection, occurredAt: inspectionEvent.occurredAt }
        : null,
    events: shipmentEvents
      .filter(({ note }) => !isReturnInspectionNote(note))
      .map(({ id, status, note, occurredAt }) => ({
        id: id.toString(),
        status,
        note,
        occurredAt,
      })),
  };
}
