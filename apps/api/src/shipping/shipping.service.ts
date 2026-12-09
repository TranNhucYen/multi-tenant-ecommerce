import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type ShippingCarrier } from '../generated/prisma/client';
import { assertOrderLock } from '../orders/order-finance';
import { PrismaService } from '../prisma/prisma.service';
import { assertActiveStore } from '../stores/assert-active-store';
import type {
  CreateShipmentDto,
  CreateShippingCarrierDto,
  UpdateShippingCarrierDto,
} from './dto/shipping.dto';
import { SELF_DELIVERY_NAME } from './shipping.constants';

const shipmentInclude = {
  shippingCarriers: { select: { name: true, trackingUrlTemplate: true } },
  shipmentEvents: { orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }] },
  orders: { select: { shippingFee: true } },
} satisfies Prisma.ShipmentInclude;

type ShipmentDetail = Prisma.ShipmentGetPayload<{
  include: typeof shipmentInclude;
}>;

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
    events: shipmentEvents.map(({ id, status, note, occurredAt }) => ({
      id: id.toString(),
      status,
      note,
      occurredAt,
    })),
  };
}
