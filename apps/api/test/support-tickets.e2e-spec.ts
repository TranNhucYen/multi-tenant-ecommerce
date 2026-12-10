import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { afterAll, beforeAll, expect, it } from '@jest/globals';
import type { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { ZodValidationPipe } from 'nestjs-zod';
import request from 'supertest';
import type { AdminRoleType } from '../src/generated/prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { SupportTicketsModule } from '../src/support-tickets/support-tickets.module';
import {
  describeWithDatabase,
  openTestDatabase,
} from './postgres-test-database';

const secret = 'support-tickets-test-access-key';
const ticketData = {
  subject: 'Need help',
  description: 'Please review this request.',
};

describeWithDatabase('Support tickets (PostgreSQL)', () => {
  let database: Awaited<ReturnType<typeof openTestDatabase>>;
  let app: INestApplication<Server>;
  let ticketPermissionId: bigint;

  beforeAll(async () => {
    database = await openTestDatabase();
    const permission = await database.prisma.permission.create({
      data: { code: 'ticket:create' },
    });
    ticketPermissionId = permission.id;
    const module = await Test.createTestingModule({
      imports: [
        SupportTicketsModule,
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

  function api() {
    return request(app.getHttpServer());
  }

  async function createAccount(adminRole: AdminRoleType | null = null) {
    const user = await database.prisma.user.create({
      data: {
        email: `${randomUUID()}@example.test`,
        fullName: 'Ticket test user',
        password: 'fixture',
        type: adminRole ? 'admin' : 'seller',
        adminRole,
      },
    });
    const token = new JwtService().sign(
      { sub: user.id.toString(), type: 'access' },
      { secret },
    );
    return { id: user.id, auth: { Authorization: `Bearer ${token}` } };
  }

  async function createShop(ownerId: bigint) {
    const { prisma } = database;
    const store = await prisma.store.create({
      data: { name: 'Ticket store', slug: randomUUID(), ownerId },
    });
    const role = await prisma.role.create({
      data: { storeId: store.id, name: 'Support staff' },
    });
    await prisma.storeMember.create({
      data: { userId: ownerId, storeId: store.id, roleId: role.id },
    });
    await prisma.rolePermission.create({
      data: { roleId: role.id, permissionId: ticketPermissionId },
    });
    return { storeId: store.id, roleId: role.id };
  }

  function submit(
    account: Awaited<ReturnType<typeof createAccount>>,
    storeId?: bigint,
  ) {
    return api()
      .post('/support-tickets')
      .set(account.auth)
      .send({ ...ticketData, storeId: storeId?.toString() });
  }

  it('checks store membership and permission, and keeps seller ticket reads private', async () => {
    const { prisma } = database;
    const seller = await createAccount();
    const staff = await createAccount();
    const outsider = await createAccount();
    const operator = await createAccount('operator');
    const { storeId, roleId } = await createShop(seller.id);
    const restrictedRole = await prisma.role.create({
      data: { storeId, name: 'Without support' },
    });
    await prisma.storeMember.create({
      data: { userId: staff.id, storeId, roleId: restrictedRole.id },
    });

    await submit(outsider, storeId).expect(403);
    await submit(staff, storeId).expect(403);
    await submit(operator, storeId).expect(403);
    const account = await submit(seller).expect(201);
    expect(account.body).toMatchObject({
      reporterId: seller.id.toString(),
      storeId: null,
      status: 'open',
      assignedTo: null,
      resolvedAt: null,
    });
    await prisma.storeMember.update({
      where: { userId_storeId: { userId: staff.id, storeId } },
      data: { roleId },
    });
    const staffTicket = await submit(staff, storeId).expect(201);
    expect(staffTicket.body).toMatchObject({
      reporterId: staff.id.toString(),
      storeId: storeId.toString(),
      status: 'open',
    });
    await api()
      .get(`/support-tickets/${staffTicket.body.id}`)
      .set(seller.auth)
      .expect(404);
    await api()
      .get(`/support-tickets/${staffTicket.body.id}`)
      .set(staff.auth)
      .expect(200);
    const mine = await api()
      .get('/support-tickets')
      .set(seller.auth)
      .expect(200);
    expect(mine.body.items).toEqual([account.body]);
    await api().get('/admin/support-tickets').set(seller.auth).expect(403);
  });

  it('claims a ticket once and maintains its resolution timestamp through reopening and closure', async () => {
    const seller = await createAccount();
    const first = await createAccount('operator');
    const second = await createAccount('operator');
    const manager = await createAccount('manager');
    const { storeId } = await createShop(seller.id);
    const ticket = await submit(seller, storeId).expect(201);
    const admin = `/admin/support-tickets/${ticket.body.id}`;
    const assign = (operator: typeof first) =>
      api().post(`${admin}/claim`).set(operator.auth);
    const change = (operator: typeof first, status: string) =>
      api().patch(`${admin}/status`).set(operator.auth).send({ status });

    const queue = await api()
      .get('/admin/support-tickets')
      .set(first.auth)
      .query({
        assignment: 'unassigned',
        status: 'open',
        storeId: storeId.toString(),
      })
      .expect(200);
    expect(queue.body.items).toEqual([ticket.body]);
    await change(first, 'resolved').expect(409);
    const claims = await Promise.all([assign(first), assign(second)]);
    expect(claims.map(({ status }) => status).sort()).toEqual([200, 409]);
    const [assignee, other] =
      claims[0]?.status === 200 ? [first, second] : [second, first];
    const claimed = await assign(assignee).expect(200);
    expect(claimed.body).toMatchObject({
      assignedTo: assignee.id.toString(),
      status: 'in_progress',
      resolvedAt: null,
    });
    const assigned = await api()
      .get('/admin/support-tickets')
      .set(assignee.auth)
      .query({ assignment: 'mine', storeId: storeId.toString() })
      .expect(200);
    expect(assigned.body.items).toEqual([claimed.body]);
    await change(other, 'resolved').expect(403);
    await change(assignee, 'closed').expect(409);

    const resolved = await change(assignee, 'resolved').expect(200);
    expect(resolved.body).toMatchObject({
      status: 'resolved',
      resolvedAt: expect.any(String),
    });
    await change(assignee, 'resolved').expect(200, resolved.body);
    const reopened = await change(manager, 'in_progress').expect(200);
    expect(reopened.body).toMatchObject({
      status: 'in_progress',
      resolvedAt: null,
      assignedTo: assignee.id.toString(),
    });
    const resolvedAgain = await change(assignee, 'resolved').expect(200);
    const closed = await change(assignee, 'closed').expect(200);
    expect(closed.body).toMatchObject({
      status: 'closed',
      resolvedAt: resolvedAgain.body.resolvedAt,
    });
    await change(assignee, 'in_progress').expect(409);
    await api()
      .get(`/support-tickets/${ticket.body.id}`)
      .set(seller.auth)
      .expect(200, closed.body);
  });

  it('keeps support available during suspension and rejects invalid reporter relationships', async () => {
    const { prisma } = database;
    const seller = await createAccount();
    const outsider = await createAccount();
    const manager = await createAccount('manager');
    const { storeId } = await createShop(seller.id);
    await prisma.store.update({
      where: { id: storeId },
      data: { status: 'suspended' },
    });
    const response = await submit(seller, storeId).expect(201);
    const valid = `/admin/support-tickets/${response.body.id}`;
    await prisma.storeMember.update({
      where: { userId_storeId: { userId: seller.id, storeId } },
      data: { status: 'inactive' },
    });
    await submit(seller, storeId).expect(403);
    await api().post(`${valid}/claim`).set(manager.auth).expect(200);
    await api()
      .patch(`${valid}/status`)
      .set(manager.auth)
      .send({ status: 'resolved' })
      .expect(200);

    const invalid = await prisma.supportTicket.create({
      data: { ...ticketData, storeId, reporterId: outsider.id },
    });
    await api()
      .post(`/admin/support-tickets/${invalid.id}/claim`)
      .set(manager.auth)
      .expect(409);
    expect(
      await prisma.supportTicket.findUnique({ where: { id: invalid.id } }),
    ).toMatchObject({ status: 'open', assignedTo: null });
  });
});
