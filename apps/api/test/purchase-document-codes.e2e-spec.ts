import type { Server } from 'node:http';
import { afterAll, beforeAll, expect, it } from '@jest/globals';
import type { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { ZodValidationPipe } from 'nestjs-zod';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { PurchaseInvoicesModule } from '../src/purchase-invoices/purchase-invoices.module';
import { PurchaseOrdersModule } from '../src/purchase-orders/purchase-orders.module';
import { PurchaseReturnsModule } from '../src/purchase-returns/purchase-returns.module';
import {
  describeWithDatabase,
  openTestDatabase,
} from './postgres-test-database';
import { seedCheckout } from './promotion-test-database';

const secret = 'purchase-document-codes-test-key';

describeWithDatabase('Purchase document codes (PostgreSQL)', () => {
  let database: Awaited<ReturnType<typeof openTestDatabase>>;
  let app: INestApplication<Server>;

  beforeAll(async () => {
    database = await openTestDatabase();
    const module = await Test.createTestingModule({
      imports: [
        PurchaseOrdersModule,
        PurchaseInvoicesModule,
        PurchaseReturnsModule,
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          skipProcessEnv: true,
          load: [() => ({ JWT_ACCESS_SECRET: secret })],
        }),
      ],
    })
      .overrideProvider(PrismaService)
      .useValue(database.prisma)
      .compile();
    app = module.createNestApplication<INestApplication<Server>>();
    app.useGlobalPipes(new ZodValidationPipe());
    await app.init();
  }, 20_000);

  afterAll(async () => {
    try {
      await app?.close();
    } finally {
      await database?.close();
    }
  }, 20_000);

  it('reserves unique codes ahead of creation and saves the codes shown on the forms', async () => {
    const { prisma } = database;
    const {
      storeId,
      actorId,
      shoppers: [shopper],
    } = await seedCheckout(prisma);
    const member = await prisma.storeMember.findUniqueOrThrow({
      where: { userId_storeId: { userId: actorId, storeId } },
    });
    const permissions = await prisma.permission.createManyAndReturn({
      data: ['purchase:create', 'purchase:pay', 'purchase_return:manage'].map(
        (code) => ({ code }),
      ),
    });
    await prisma.rolePermission.createMany({
      data: permissions.map(({ id }) => ({
        permissionId: id,
        roleId: member.roleId,
      })),
    });
    const supplier = await prisma.supplier.create({
      data: { storeId, name: 'Supplier' },
    });
    const token = new JwtService().sign(
      { sub: actorId.toString(), type: 'access' },
      { secret },
    );
    const post = (path: string) =>
      request(app.getHttpServer())
        .post(`/stores/${storeId}/${path}`)
        .auth(token, { type: 'bearer' });
    const payload = {
      supplierId: supplier.id.toString(),
      items: [
        {
          variantId: shopper.variantId.toString(),
          variantUnitId: shopper.variantUnitId.toString(),
          quantity: 2,
          unitCost: '12.50',
        },
      ],
    };
    const { body: manual } = await post('purchase-orders')
      .send({ ...payload, code: ' LEGACY-PO ' })
      .expect(201);
    expect(manual.code).toBe('LEGACY-PO');
    const reserved = `PN-${(BigInt(manual.id) + 1n).toString().padStart(6, '0')}`;
    await prisma.purchaseOrder.update({
      where: { id: BigInt(manual.id) },
      data: { code: reserved },
    });

    const [{ body: firstCode }, { body: secondCode }] = await Promise.all([
      post('purchase-orders/reserve-code').expect(201),
      post('purchase-orders/reserve-code').expect(201),
    ]);
    expect(new Set([reserved, firstCode.code, secondCode.code]).size).toBe(3);
    await expect(
      prisma.purchaseOrder.count({ where: { storeId } }),
    ).resolves.toBe(1);
    const [{ body: first }, { body: second }] = await Promise.all([
      post('purchase-orders')
        .send({
          ...payload,
          codeReservation: firstCode.reservation,
          code: 'OVERRIDE',
        })
        .expect(201),
      post('purchase-orders')
        .send({ ...payload, codeReservation: secondCode.reservation })
        .expect(201),
    ]);
    expect(first.code).toBe(firstCode.code);
    expect(second.code).toBe(secondCode.code);
    expect(new Set([reserved, first.code, second.code]).size).toBe(3);
    for (const draft of [first, second]) {
      expect(draft).toMatchObject({
        code: `PN-${String(draft.id).padStart(6, '0')}`,
        totalAmount: '25',
        items: [{ quantity: 2, variantId: shopper.variantId.toString() }],
      });
    }
    await post('purchase-orders')
      .send({ ...payload, codeReservation: firstCode.reservation })
      .expect(409);
    await post('purchase-returns')
      .send({
        ...payload,
        reason: 'Supplier return',
        codeReservation: secondCode.reservation,
      })
      .expect(400);

    await post(`purchase-orders/${first.id}/order`).expect(201);
    const { body: invoiceCode } = await post(
      'purchase-invoices/reserve-code',
    ).expect(201);
    const { body: invoice } = await post('purchase-invoices')
      .send({
        purchaseOrderId: first.id,
        codeReservation: invoiceCode.reservation,
        supplierInvoiceNo: 'NCC-452',
        totalAmount: '25',
      })
      .expect(201);
    expect(invoice.code).toBe(invoiceCode.code);
    expect(invoice).toMatchObject({
      code: `HDM-${String(invoice.id).padStart(6, '0')}`,
      supplierInvoiceNo: 'NCC-452',
      purchaseOrderId: first.id,
    });

    const { body: returnCode } = await post(
      'purchase-returns/reserve-code',
    ).expect(201);
    const { body: returned } = await post('purchase-returns')
      .send({
        ...payload,
        reason: 'Supplier return',
        codeReservation: returnCode.reservation,
      })
      .expect(201);
    expect(returned.code).toBe(returnCode.code);
    expect(returned).toMatchObject({
      code: `THN-${String(returned.id).padStart(6, '0')}`,
      totalAmount: '25',
      items: [{ quantity: 2, variantId: shopper.variantId.toString() }],
    });
  });
});
