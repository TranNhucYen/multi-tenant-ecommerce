import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, expect, it } from '@jest/globals';
import { ZodValidationPipe } from 'nestjs-zod';
import request from 'supertest';
import type { AdminRoleType } from '../src/generated/prisma/client';
import { PlatformAdminModule } from '../src/platform-admin/platform-admin.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { StoresModule } from '../src/stores/stores.module';
import {
  describeWithDatabase,
  openTestDatabase,
} from './postgres-test-database';

const secret = 'platform-admin-test-access-key';

describeWithDatabase('Platform administration (PostgreSQL)', () => {
  let database: Awaited<ReturnType<typeof openTestDatabase>>;
  let app: INestApplication<Server>;

  beforeAll(async () => {
    database = await openTestDatabase();
    const module = await Test.createTestingModule({
      imports: [
        PlatformAdminModule,
        StoresModule,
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

  async function createAccount(role: 'seller' | AdminRoleType) {
    const user = await database.prisma.user.create({
      data: {
        email: `${randomUUID()}@example.test`,
        fullName: 'Platform test account',
        password: 'fixture',
        type: role === 'seller' ? 'seller' : 'admin',
        adminRole: role === 'seller' ? null : role,
      },
    });
    const token = new JwtService().sign(
      { sub: user.id.toString(), type: 'access' },
      { secret },
    );
    return { id: user.id, auth: { Authorization: `Bearer ${token}` } };
  }

  it('enforces platform roles and protects super-admin accounts', async () => {
    const seller = await createAccount('seller');
    const operator = await createAccount('operator');
    const manager = await createAccount('manager');
    const admin = await createAccount('super_admin');
    const peerAdmin = await createAccount('super_admin');
    const lock = (actor: typeof admin, target: typeof admin) =>
      api()
        .patch(`/admin/users/${target.id}/status`)
        .set(actor.auth)
        .send({ status: 'locked', reason: 'Manual account review' });

    await lock(seller, operator).expect(403);
    await lock(operator, seller).expect(403);
    await lock(manager, operator).expect(403);
    await lock(manager, manager).expect(403);
    await lock(admin, peerAdmin).expect(403);
    await api().get('/admin/stores').set(operator.auth).expect(403);
    const sellers = await api()
      .get('/admin/users')
      .set(manager.auth)
      .expect(200);
    const listed = sellers.body as { users: { id: string; type: string }[] };
    expect(listed.users).toContainEqual(
      expect.objectContaining({ id: seller.id.toString(), type: 'seller' }),
    );
    expect(listed.users.every(({ type }) => type === 'seller')).toBe(true);
    await lock(admin, operator).expect(200);
    await api()
      .get('/admin/audit-logs')
      .query({ targetType: 'user', targetId: operator.id.toString() })
      .set(manager.auth)
      .expect(403);
    const logs = await api()
      .get('/admin/audit-logs')
      .query({ targetType: 'user', targetId: operator.id.toString() })
      .set(admin.auth)
      .expect(200);
    expect(logs.body).toMatchObject({
      logs: [{ adminId: admin.id.toString(), action: 'lock_user' }],
    });
    await expect(
      database.prisma.user.findUnique({ where: { id: peerAdmin.id } }),
    ).resolves.toMatchObject({ status: 'active' });
  });

  it('locks and unlocks seller access while auditing actual changes once', async () => {
    const seller = await createAccount('seller');
    const manager = await createAccount('manager');
    const path = `/admin/users/${seller.id}/status`;
    const setStatus = (status: 'locked' | 'active', reason: string) =>
      api().patch(path).set(manager.auth).send({ status, reason });
    await api().get('/stores/mine').set(seller.auth).expect(200);
    await setStatus('locked', '  ').expect(400);
    const attempts = await Promise.all([
      setStatus('locked', 'Account under review'),
      setStatus('locked', 'Account under review'),
    ]);
    expect(attempts.map(({ status }) => status)).toEqual([200, 200]);
    expect(attempts[0]?.body).toMatchObject({
      id: seller.id.toString(),
      status: 'locked',
    });
    expect(attempts[0]?.body).not.toHaveProperty('password');
    await api().get('/stores/mine').set(seller.auth).expect(401);
    await setStatus('active', 'Review completed').expect(200);
    await api().get('/stores/mine').set(seller.auth).expect(200);

    const history = await api()
      .get('/admin/audit-logs')
      .set(manager.auth)
      .query({ targetType: 'user', targetId: seller.id.toString() })
      .expect(200);
    expect(history.body).toMatchObject({
      logs: [
        {
          action: 'unlock_user',
          note: 'Review completed',
          adminId: manager.id.toString(),
        },
        {
          action: 'lock_user',
          note: 'Account under review',
          adminId: manager.id.toString(),
        },
      ],
    });
  });

  it('suspends and reopens stores and records the correct audit target', async () => {
    const [owner, manager] = [
      await createAccount('seller'),
      await createAccount('manager'),
    ];
    const store = await database.prisma.store.create({
      data: { ownerId: owner.id, name: 'Test store', slug: randomUUID() },
    });
    const path = `/admin/stores/${store.id}/status`;
    const update = (status: 'suspended' | 'active', reason: string) =>
      api().patch(path).set(manager.auth).send({ status, reason });
    await update('suspended', 'Policy review').expect(200);
    await update('suspended', 'Policy review').expect(200);
    await update('active', 'Policy review resolved').expect(200);
    const result = await api()
      .get('/admin/stores')
      .set(manager.auth)
      .expect(200);
    expect(result.body).toMatchObject({
      stores: [
        expect.objectContaining({ id: store.id.toString(), status: 'active' }),
      ],
    });

    const audit = await api()
      .get('/admin/audit-logs')
      .set(manager.auth)
      .query({ targetType: 'store', targetId: store.id.toString() })
      .expect(200);
    expect(audit.body).toMatchObject({
      logs: [
        {
          action: 'reactivate_store',
          targetType: 'store',
          targetId: store.id.toString(),
          note: 'Policy review resolved',
        },
        {
          action: 'suspend_store',
          targetType: 'store',
          targetId: store.id.toString(),
          note: 'Policy review',
        },
      ],
    });
    expect((audit.body as { logs: unknown[] }).logs).toHaveLength(2);
  });
});
