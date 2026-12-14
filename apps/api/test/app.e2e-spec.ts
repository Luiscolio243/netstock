import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import ExcelJS from 'exceljs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { hashPassword } from '../src/auth/password.js';
import { ENV, type Env } from '../src/config/env.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

const PASSWORD = 'e2e-password-123';
let app: NestExpressApplication;
let prisma: PrismaService;
const ids = { lhg: '', onu: '' };
const tokens = { admin: '', tech: '', viewer: '' };
let refreshCookie = '';

const http = () => request(app.getHttpServer());
const as = (role: keyof typeof tokens) => ({ Authorization: `Bearer ${tokens[role]}` });

async function login(username: string) {
  const res = await http().post('/api/auth/login').send({ username, password: PASSWORD }).expect(200);
  return res;
}

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication<NestExpressApplication>({ logger: ['error'] });
  configureApp(app, app.get<Env>(ENV));
  await app.init();
  prisma = app.get(PrismaService);

  // Fresh data for every run.
  await prisma.$executeRawUnsafe(
    'TRUNCATE "DeviceEvent", "Device", "RefreshToken", "AgentKey", "VisionRequest", "User", "DeviceModel", "Brand", "Branch" CASCADE',
  );
  const branch = await prisma.branch.create({ data: { name: 'Los Mochis', code: 'LMM' } });
  const mikrotik = await prisma.brand.create({ data: { name: 'MikroTik' } });
  const cdata = await prisma.brand.create({ data: { name: 'Cdata' } });
  ids.lhg = (
    await prisma.deviceModel.create({ data: { brandId: mikrotik.id, name: 'LHG 5', type: 'ROUTER' } })
  ).id;
  ids.onu = (
    await prisma.deviceModel.create({ data: { brandId: cdata.id, name: 'ONU genérica', type: 'ONU' } })
  ).id;
  const passwordHash = await hashPassword(PASSWORD);
  for (const [username, role] of [
    ['admin', 'ADMIN'],
    ['tecnico', 'TECHNICIAN'],
    ['demo', 'VIEWER'],
  ] as const) {
    await prisma.user.create({ data: { username, name: username, role, branchId: branch.id, passwordHash } });
  }

  const adminLogin = await login('admin');
  tokens.admin = adminLogin.body.accessToken;
  refreshCookie = [adminLogin.headers['set-cookie']].flat()[0] as string;
  tokens.tech = (await login('tecnico')).body.accessToken;
  tokens.viewer = (await login('demo')).body.accessToken;
});

afterAll(async () => {
  await app?.close();
});

describe('Technician flow: login → create → duplicate → change status → history', () => {
  let deviceId = '';

  it('creates a device from a barcode scan', async () => {
    const res = await http()
      .post('/api/devices')
      .set(as('tech'))
      .send({
        serial: 'hd208a1b2c3',
        mac: '488f5a010203',
        modelId: ids.lhg,
        status: 'DAMAGED',
        source: 'BARCODE',
      })
      .expect(201);

    deviceId = res.body.id;
    expect(res.body).toMatchObject({
      serial: 'HD208A1B2C3',
      mac: '48:8F:5A:01:02:03',
      status: 'DAMAGED',
      source: 'BARCODE',
      createdBy: { name: 'tecnico' },
    });
  });

  it('refuses the same serial with 409 and points to the existing device', async () => {
    const res = await http()
      .post('/api/devices')
      .set(as('tech'))
      .send({ serial: 'HD208A1B2C3', modelId: ids.onu, status: 'RECOVERED' })
      .expect(409);

    expect(res.body).toMatchObject({ code: 'DEVICE_EXISTS', deviceId });
    expect(res.body.device.serial).toBe('HD208A1B2C3');
  });

  it('finds it by serial right after a scan', async () => {
    const res = await http()
      .get('/api/devices/lookup')
      .query({ serial: 'hd208a1b2c3' })
      .set(as('tech'))
      .expect(200);
    expect(res.body.id).toBe(deviceId);
  });

  it('changes the status with a note', async () => {
    const res = await http()
      .patch(`/api/devices/${deviceId}`)
      .set(as('tech'))
      .send({ status: 'RECOVERED', eventNote: 'Netinstall OK', source: 'BARCODE' })
      .expect(200);
    expect(res.body.status).toBe('RECOVERED');
  });

  it('shows the whole history, newest first, with who and where', async () => {
    const res = await http().get(`/api/devices/${deviceId}`).set(as('admin')).expect(200);

    expect(res.body.events).toHaveLength(2);
    expect(res.body.events[0]).toMatchObject({
      type: 'STATUS_CHANGED',
      fromStatus: 'DAMAGED',
      toStatus: 'RECOVERED',
      notes: 'Netinstall OK',
      source: 'BARCODE',
      actor: { username: 'tecnico' },
    });
    expect(res.body.events[1]).toMatchObject({ type: 'CREATED', toStatus: 'DAMAGED' });
  });

  it('exports the filtered list as .xlsx', async () => {
    const res = await http()
      .get('/api/devices/export')
      .query({ status: 'RECOVERED' })
      .set(as('tech'))
      .expect(200);
    expect(res.headers['content-type']).toContain('spreadsheetml');
    expect(res.headers['x-export-count']).toBe('1');
  });

  it('counts it in the dashboard', async () => {
    const res = await http().get('/api/stats').set(as('admin')).expect(200);
    expect(res.body.totals).toMatchObject({ total: 1, recovered: 1 });
  });
});

describe('Access control', () => {
  it('requires a session', async () => {
    await http().get('/api/devices').expect(401);
    await http().get('/api/devices').set('Authorization', 'Bearer not-a-jwt').expect(401);
  });

  it.each([
    ['get', '/api/users'],
    ['post', '/api/users'],
    ['get', '/api/agent-keys'],
    ['get', '/api/stats'],
    ['post', '/api/branches'],
    ['post', '/api/catalog/brands'],
    ['delete', '/api/devices/any-id'],
  ] as const)('a technician gets 403 on admin endpoint %s %s', async (method, path) => {
    await http()[method](path).set(as('tech')).send({}).expect(403);
  });

  it('the demo account can read admin screens', async () => {
    await http().get('/api/stats').set(as('viewer')).expect(200);
    await http().get('/api/users').set(as('viewer')).expect(200);
    await http().get('/api/devices').set(as('viewer')).expect(200);
  });

  it.each([
    ['post', '/api/devices'],
    ['patch', '/api/devices/any-id'],
    ['post', '/api/users'],
    ['post', '/api/vision/extract'],
    ['post', '/api/agent-keys'],
  ] as const)('the demo account cannot write: %s %s', async (method, path) => {
    const res = await http()[method](path).set(as('viewer')).send({}).expect(403);
    expect(res.body.code).toBe('READ_ONLY');
  });

  it('an agent key is not a user session, and a user token is not an agent key', async () => {
    await http().get('/api/devices').set('X-Agent-Key', 'nsk_fake').expect(401);
    await http().get('/api/agent/ping').set(as('admin')).expect(401);
  });
});

describe('Excel import (Admin → Importar)', () => {
  let file: Buffer;

  beforeAll(async () => {
    // The workshop's layout: title lines, column titles in row 3, one sheet per model.
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('LHG 5');
    ws.getCell('B1').value = 'Recuperacion de equipos de red';
    ws.getRow(3).values = [
      null,
      'Fecha revisión',
      'Sucursal Origen',
      'Numero Serie',
      'Estatus Inicial',
      'Estatus Final',
      'Observaciones',
    ];
    ws.getRow(4).values = [
      null,
      new Date(Date.UTC(2026, 9, 27)),
      'Los Mochis',
      'HEIMPORT0001',
      'Reciclaje electronico',
      'Recuperado',
      'Cambio de eliminador',
    ];
    ws.getRow(5).values = [
      null,
      new Date(Date.UTC(2026, 9, 27)),
      null,
      'HD208A1B2C3',
      'Reciclaje electronico',
      'Recuperado',
      null,
    ];
    ws.getRow(6).values = [
      null,
      new Date(Date.UTC(2026, 9, 28)),
      null,
      'HEIMPORT0002',
      null,
      'Inventado',
      null,
    ];
    file = Buffer.from(await wb.xlsx.writeBuffer());
  });

  const send = (path: string, role: keyof typeof tokens) =>
    http().post(path).set(as(role)).attach('file', file, 'equipos.xlsx');

  it('previews without writing anything', async () => {
    const res = await send('/api/import/devices/preview', 'admin').expect(200);
    expect(res.body.summary).toEqual({ NEW: 1, EXISTS: 1, ERROR: 1, SKIPPED: 0 });
    expect(res.body.rows[0]).toMatchObject({
      serial: 'HEIMPORT0001',
      model: 'MikroTik LHG 5',
      result: 'NEW',
    });
    expect(await prisma.device.count({ where: { serial: 'HEIMPORT0001' } })).toBe(0);
  });

  it('imports the new rows with the sheet date and an IMPORT history entry', async () => {
    const res = await send('/api/import/devices', 'admin').expect(201);
    expect(res.body.created).toBe(1);

    const list = await http().get('/api/devices').query({ source: 'IMPORT' }).set(as('admin')).expect(200);
    expect(list.body.items).toHaveLength(1);
    const device = await http().get(`/api/devices/${list.body.items[0].id}`).set(as('admin')).expect(200);
    expect(device.body).toMatchObject({
      serial: 'HEIMPORT0001',
      status: 'RECOVERED',
      source: 'IMPORT',
      createdAt: '2026-10-27T19:00:00.000Z',
      notes: 'Estatus inicial: Reciclaje electronico. Cambio de eliminador',
    });
    expect(device.body.events).toEqual([
      expect.objectContaining({ type: 'CREATED', source: 'IMPORT', toStatus: 'RECOVERED' }),
    ]);

    // Importing the same file again changes nothing.
    const again = await send('/api/import/devices', 'admin').expect(201);
    expect(again.body).toMatchObject({ created: 0, summary: { NEW: 0, EXISTS: 2, ERROR: 1 } });
  });

  it('creates the models missing from the catalog only when asked, in the chosen brand', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('RB5009');
    ws.getRow(1).values = ['Numero Serie', 'Estatus Final'];
    ws.getRow(2).values = ['HG100TEST01', null];
    const newModelFile = Buffer.from(await wb.xlsx.writeBuffer());
    const mikrotik = await prisma.brand.findUniqueOrThrow({ where: { name: 'MikroTik' } });
    const post = (path: string, brandId?: string) => {
      const req = http().post(path).set(as('admin')).attach('file', newModelFile, 'rb.xlsx');
      return brandId === undefined ? req : req.field('createModelsBrandId', brandId);
    };

    const strict = await post('/api/import/devices/preview').expect(200);
    expect(strict.body).toMatchObject({ summary: { NEW: 0, ERROR: 1 }, newModels: [] });

    const bad = await post('/api/import/devices/preview', 'no-such-brand').expect(400);
    expect(bad.body.code).toBe('IMPORT_BAD_BRAND');

    const res = await post('/api/import/devices', mikrotik.id).expect(201);
    expect(res.body).toMatchObject({ created: 1, newModels: ['MikroTik RB5009'] });
    const device = await prisma.device.findUniqueOrThrow({
      where: { serial: 'HG100TEST01' },
      include: { model: true },
    });
    // No status in the sheet: it waits for a technician.
    expect(device).toMatchObject({ status: 'IN_REVIEW', model: { name: 'RB5009', brandId: mikrotik.id } });
  });

  it('is for admins only, and rejects files that are not .xlsx', async () => {
    await send('/api/import/devices/preview', 'tech').expect(403);
    const viewer = await send('/api/import/devices', 'viewer').expect(403);
    expect(viewer.body.code).toBe('READ_ONLY');
    const csv = await http()
      .post('/api/import/devices/preview')
      .set(as('admin'))
      .attach('file', Buffer.from('Numero Serie\nHE1'), 'equipos.xlsx')
      .expect(400);
    expect(csv.body.code).toBe('IMPORT_BAD_FILE');
  });
});

describe('Session and hardening', () => {
  it('keeps the refresh token in an httpOnly, SameSite=Strict cookie scoped to /api/auth', () => {
    expect(refreshCookie).toMatch(/^ns_refresh=/);
    expect(refreshCookie).toMatch(/HttpOnly/i);
    expect(refreshCookie).toMatch(/SameSite=Strict/i);
    expect(refreshCookie).toMatch(/Path=\/api\/auth/i);
  });

  it('refreshes the session from the cookie alone', async () => {
    const res = await http()
      .post('/api/auth/refresh')
      .set('Cookie', refreshCookie.split(';')[0]!)
      .expect(200);
    expect(res.body.accessToken).toBeTruthy();
  });

  it('rejects a wrong password without saying which part was wrong', async () => {
    const res = await http()
      .post('/api/auth/login')
      .send({ username: 'admin', password: 'nope-nope' })
      .expect(401);
    expect(res.body.message).toBe('Usuario o contraseña incorrectos');
  });

  it('rejects a non-image upload even when it claims to be a JPEG', async () => {
    const device = await http()
      .post('/api/devices')
      .set(as('tech'))
      .send({ serial: 'CDTC0001', modelId: ids.onu, status: 'DAMAGED' })
      .expect(201);
    await http()
      .post(`/api/devices/${device.body.id}/photo`)
      .set(as('tech'))
      .attach('photo', Buffer.from('<?php echo 1; ?>'), { filename: 'x.jpg', contentType: 'image/jpeg' })
      .expect(415);
  });

  it('has a liveness probe that does not need the database', async () => {
    await http().get('/api/health/live').expect(200, { status: 'ok' });
  });

  it('sends security headers and hides the framework', async () => {
    const res = await http().get('/api/health').expect(200);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('Deleting records created by mistake (Admin)', () => {
  it('lists how much each branch is used', async () => {
    const res = await http().get('/api/branches').set(as('admin')).expect(200);
    const lmm = (res.body as { code: string; usage: { devices: number; users: number } }[]).find(
      (b) => b.code === 'LMM',
    );
    expect(lmm?.usage.users).toBeGreaterThan(0);
    expect(lmm?.usage.devices).toBeGreaterThan(0);
  });

  it('deletes an empty branch but refuses one with devices or users', async () => {
    const empty = await http()
      .post('/api/branches')
      .set(as('admin'))
      .send({ name: 'Por error', code: 'ERR' })
      .expect(201);
    await http().delete(`/api/branches/${empty.body.id}`).set(as('admin')).expect(204);
    await http().delete(`/api/branches/${empty.body.id}`).set(as('admin')).expect(404);

    const lmm = await prisma.branch.findUniqueOrThrow({ where: { code: 'LMM' } });
    const res = await http().delete(`/api/branches/${lmm.id}`).set(as('admin')).expect(409);
    expect(res.body.code).toBe('IN_USE');
    expect(res.body.message).toMatch(/^La sucursal tiene \d+ equipos? y \d+ usuarios?/);
  });

  it('deletes an unused account, keeps one with history and never the admin itself', async () => {
    const created = await http()
      .post('/api/users')
      .set(as('admin'))
      .send({ username: 'porerror', name: 'Por error', password: 'secreta-123', role: 'TECHNICIAN' })
      .expect(201);
    const list = await http().get('/api/users').set(as('admin')).expect(200);
    expect(
      (list.body as { id: string; usage: unknown }[]).find((u) => u.id === created.body.id)?.usage,
    ).toEqual({ devices: 0, events: 0 });
    await http().delete(`/api/users/${created.body.id}`).set(as('admin')).expect(204);

    const tech = await prisma.user.findUniqueOrThrow({ where: { username: 'tecnico' } });
    const res = await http().delete(`/api/users/${tech.id}`).set(as('admin')).expect(409);
    expect(res.body.code).toBe('IN_USE');

    const admin = await prisma.user.findUniqueOrThrow({ where: { username: 'admin' } });
    await http().delete(`/api/users/${admin.id}`).set(as('admin')).expect(400);
  });

  it('deletes a brand with its unused models, but not a model or brand with devices', async () => {
    const brand = await http()
      .post('/api/catalog/brands')
      .set(as('admin'))
      .send({ name: 'Huawei' })
      .expect(201);
    const model = await http()
      .post('/api/catalog/models')
      .set(as('admin'))
      .send({ brandId: brand.body.id, name: 'HG8245', type: 'ONU' })
      .expect(201);
    const spare = await http()
      .post('/api/catalog/models')
      .set(as('admin'))
      .send({ brandId: brand.body.id, name: 'HG8310', type: 'ONU' })
      .expect(201);

    await http().delete(`/api/catalog/models/${spare.body.id}`).set(as('admin')).expect(204);
    await http().delete(`/api/catalog/brands/${brand.body.id}`).set(as('admin')).expect(204);
    expect(await prisma.deviceModel.findUnique({ where: { id: model.body.id } })).toBeNull();

    const inUse = await http().delete(`/api/catalog/models/${ids.lhg}`).set(as('admin')).expect(409);
    expect(inUse.body.message).toMatch(/^El modelo tiene \d+ equipos?/);
    const mikrotik = await prisma.brand.findUniqueOrThrow({ where: { name: 'MikroTik' } });
    await http().delete(`/api/catalog/brands/${mikrotik.id}`).set(as('admin')).expect(409);

    const catalog = await http().get('/api/catalog/brands?includeInactive=true').set(as('admin')).expect(200);
    const lhg = (catalog.body as { models: { id: string; usage: { devices: number } }[] }[])
      .flatMap((b) => b.models)
      .find((m) => m.id === ids.lhg);
    expect(lhg?.usage.devices).toBeGreaterThan(0);
  });

  it.each([
    '/api/branches/any-id',
    '/api/users/any-id',
    '/api/catalog/brands/any-id',
    '/api/catalog/models/any-id',
  ])('only an admin can delete: DELETE %s', async (path) => {
    await http().delete(path).set(as('tech')).expect(403);
    const res = await http().delete(path).set(as('viewer')).expect(403);
    expect(res.body.code).toBe('READ_ONLY');
  });
});
