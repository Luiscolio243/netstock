/**
 * Demo data for the public portfolio deployment: a read-only account, a second branch, a few
 * technicians and ~200 devices spread over the last 90 days, each with a believable history.
 *
 * Runs only when DEMO_SEED=true (or `npm run db:seed:demo`). It is deterministic (fixed PRNG seed),
 * so it can run on every start: once the first demo device exists it only moves the dates forward
 * (see keepDemoCurrent), so the dashboard never looks abandoned months after the deploy.
 */
import { randomBytes } from 'node:crypto';
import type { CaptureSource, DeviceStatus, Prisma, PrismaClient } from '../src/generated/prisma/client.js';
import { hashPassword } from '../src/auth/password.js';

const DEVICE_COUNT = 200;
const DAYS_BACK = 90;
const AGENT_LABEL = 'agent:Banco de pruebas LMM';
/** Authors of the demo records (username, display name, branch code). */
const DEMO_TECHNICIANS = [
  ['ana.ruiz', 'Ana Ruiz', 'LMM'],
  ['carlos.felix', 'Carlos Félix', 'LMM'],
  ['jorge.leyva', 'Jorge Leyva', 'CLN'],
] as const;
const DAY_MS = 86_400_000;
/** Sinaloa is UTC-7 all year (no DST since 2022). */
const LOCAL_OFFSET_MS = -7 * 3_600_000;

/** Mulberry32: tiny seeded PRNG, enough for repeatable fake data. */
function prng(seed: number) {
  let a = seed;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min: number, max: number) => min + Math.floor(next() * (max - min + 1)),
    pick: <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)]!,
    weighted: <T>(entries: ReadonlyArray<readonly [T, number]>): T => {
      let r = next() * entries.reduce((sum, [, w]) => sum + w, 0);
      for (const [value, w] of entries) if ((r -= w) <= 0) return value;
      return entries[entries.length - 1]![0];
    },
    hex: (length: number) =>
      Array.from({ length }, () => '0123456789ABCDEF'[Math.floor(next() * 16)]).join(''),
  };
}

const NOTES: Partial<Record<DeviceStatus, string[]>> = {
  RECOVERED: [
    'Reset de fábrica, quedó OK',
    'Se cambió el eliminador, funciona',
    'Probado con cliente de prueba',
  ],
  DAMAGED: ['Puerto LAN dañado', 'Óptica no levanta (LOS en rojo)', 'Antena con golpe en la carcasa'],
  NO_POWER: ['No enciende ni con otro eliminador', 'Sin LED de power'],
  NEEDS_NETINSTALL: ['Contraseña desconocida, no responde a reset', 'RouterOS corrupto, pide Netinstall'],
  E_WASTE: ['Placa quemada', 'Carcasa rota y humedad dentro'],
};

/** How a device usually moves through the bench before reaching its final status. */
const PATHS: Partial<Record<DeviceStatus, DeviceStatus[][]>> = {
  RECOVERED: [['RECOVERED'], ['DAMAGED', 'RECOVERED'], ['NEEDS_NETINSTALL', 'RECOVERED']],
  DAMAGED: [['DAMAGED']],
  NO_POWER: [['NO_POWER']],
  NEEDS_NETINSTALL: [['NEEDS_NETINSTALL'], ['DAMAGED', 'NEEDS_NETINSTALL']],
  E_WASTE: [
    ['NO_POWER', 'E_WASTE'],
    ['DAMAGED', 'E_WASTE'],
  ],
};

export async function seedDemo(prisma: PrismaClient): Promise<void> {
  const rnd = prng(20261209);
  const firstSerial = `HE${rnd.hex(10)}`;
  if (await prisma.device.findUnique({ where: { serial: firstSerial } })) {
    await keepDemoCurrent(prisma);
    return;
  }

  const password = process.env.SEED_DEMO_PASSWORD ?? '';
  if (password.length < 8)
    throw new Error('SEED_DEMO_PASSWORD must be set (min. 8 characters) for the demo seed');

  const lmm = await prisma.branch.upsert({
    where: { code: (process.env.SEED_BRANCH_CODE ?? 'LMM').toUpperCase() },
    update: {},
    create: { code: 'LMM', name: 'Los Mochis' },
  });
  const cln = await prisma.branch.upsert({
    where: { code: 'CLN' },
    update: {},
    create: { code: 'CLN', name: 'Culiacán' },
  });

  const username = (process.env.SEED_DEMO_USERNAME ?? 'demo').trim().toLowerCase();
  await prisma.user.upsert({
    where: { username },
    update: {},
    create: {
      username,
      name: 'Visitante (demo)',
      role: 'VIEWER',
      branchId: lmm.id,
      passwordHash: await hashPassword(password),
    },
  });

  // Authors of the demo records. Random passwords: nobody can sign in as them.
  const technicians = [];
  for (const [user, name, code] of DEMO_TECHNICIANS) {
    const branchId = code === 'CLN' ? cln.id : lmm.id;
    technicians.push(
      await prisma.user.upsert({
        where: { username: user },
        update: {},
        create: {
          username: user,
          name,
          role: 'TECHNICIAN',
          branchId,
          passwordHash: await hashPassword(randomBytes(24).toString('base64url')),
        },
      }),
    );
  }

  const models = await prisma.deviceModel.findMany({ include: { brand: true } });
  const byBrand = (brand: string) => models.filter((m) => m.brand.name === brand);
  const mikrotik = byBrand('MikroTik');
  const onus = [...byBrand('Cdata'), ...byBrand('Tenda')];
  if (!mikrotik.length || !onus.length) throw new Error('Run the base seed first (catalog is missing)');

  const now = Date.now();
  let created = 0;
  for (let i = 0; i < DEVICE_COUNT; i++) {
    const isRouter = rnd.next() < 0.45;
    const model = rnd.pick(isRouter ? mikrotik : onus);
    const brand = model.brand.name;
    const branch = rnd.next() < 0.7 ? lmm : cln;
    const tech = rnd.pick(technicians.filter((t) => t.branchId === branch.id));

    const finalStatus = rnd.weighted<DeviceStatus>([
      ['RECOVERED', 55],
      ['DAMAGED', 15],
      ['NO_POWER', 8],
      ['NEEDS_NETINSTALL', isRouter ? 14 : 4],
      ['E_WASTE', 6],
    ]);
    const path = rnd.pick(PATHS[finalStatus] ?? [[finalStatus]]);
    const source = rnd.weighted<CaptureSource>(
      isRouter
        ? [
            ['AGENT', 45],
            ['BARCODE', 40],
            ['AI_VISION', 10],
            ['MANUAL', 5],
          ]
        : [
            ['BARCODE', 65],
            ['AI_VISION', 22],
            ['MANUAL', 13],
          ],
    );
    const byAgent = source === 'AGENT';

    // A local calendar day in Sinaloa, during work hours (08:00–18:59 local = 15:00–01:59 UTC).
    const localDay = new Date(now + LOCAL_OFFSET_MS - rnd.int(0, DAYS_BACK - 1) * DAY_MS);
    const createdAt = new Date(
      Date.UTC(localDay.getUTCFullYear(), localDay.getUTCMonth(), localDay.getUTCDate()) -
        LOCAL_OFFSET_MS +
        (8 + rnd.int(0, 10)) * 3_600_000 +
        rnd.int(0, 3599) * 1000,
    );
    if (createdAt.getTime() > now) createdAt.setTime(now - rnd.int(1, 120) * 60_000);

    const serial =
      i === 0
        ? firstSerial
        : isRouter
          ? `HE${rnd.hex(10)}`
          : `${brand === 'Cdata' ? 'CD' : 'TD'}${rnd.int(2023, 2025)}${rnd.hex(8)}`;
    const ouis = isRouter
      ? ['48:8F:5A', '2C:C8:1B', 'DC:2C:6E']
      : brand === 'Cdata'
        ? ['E0:67:B3']
        : ['C8:3A:35'];
    const mac = `${rnd.pick(ouis)}:${rnd.hex(6).replace(/(..)(?!$)/g, '$1:')}`;

    const events: Prisma.DeviceEventCreateWithoutDeviceInput[] = [];
    const actor = byAgent ? { actorLabel: AGENT_LABEL } : { actor: { connect: { id: tech.id } } };
    events.push({ type: 'CREATED', toStatus: path[0], source, createdAt, ...actor });
    let at = createdAt.getTime();
    for (let step = 1; step < path.length; step++) {
      at = Math.min(now - 60_000, at + rnd.int(2, 96) * 3_600_000);
      events.push({
        type: 'STATUS_CHANGED',
        fromStatus: path[step - 1],
        toStatus: path[step],
        notes: rnd.pick(NOTES[path[step]!] ?? ['Revisado']),
        source: rnd.next() < 0.8 ? 'BARCODE' : 'MANUAL',
        createdAt: new Date(at),
        actor: { connect: { id: tech.id } },
      });
    }
    if (rnd.next() < 0.12) {
      at = Math.min(now - 30_000, at + rnd.int(1, 72) * 3_600_000);
      events.push({
        type: 'RESCANNED',
        source: 'BARCODE',
        createdAt: new Date(at),
        actor: { connect: { id: tech.id } },
      });
    }

    await prisma.device.create({
      data: {
        serial,
        mac,
        gponSn: isRouter ? null : `${brand === 'Cdata' ? 'CDTC' : 'TDTC'}${rnd.hex(8)}`,
        firmware: byAgent ? rnd.pick(['6.49.13', '6.49.17', '7.15.3', '7.16.2']) : null,
        identity: byAgent ? `LHG-Cliente-${String(rnd.int(1, 999)).padStart(3, '0')}` : null,
        model: { connect: { id: model.id } },
        status: finalStatus,
        notes: rnd.next() < 0.35 ? rnd.pick(NOTES[finalStatus] ?? []) : null,
        source,
        branch: { connect: { id: branch.id } },
        ...(byAgent ? {} : { createdBy: { connect: { id: tech.id } } }),
        createdAt,
        updatedAt: new Date(at),
        events: { create: events },
      },
    });
    created++;
  }
  console.log(`✔ Demo: ${created} devices, read-only user "${username}"`);
}

/**
 * Moves every device and history date forward by the whole days elapsed since the newest record,
 * so the demo always covers "the last 90 days". Only ever runs with DEMO_SEED=true, i.e. on a
 * database that holds nothing but demo data.
 */
async function keepDemoCurrent(prisma: PrismaClient): Promise<void> {
  const latest = await prisma.device.findFirst({
    orderBy: { createdAt: 'desc' },
    select: { createdAt: true },
  });
  const days = latest ? Math.floor((Date.now() - latest.createdAt.getTime()) / DAY_MS) : 0;
  if (days < 1) {
    console.log('✔ Demo data already present and current');
    return;
  }
  await prisma.$transaction([
    prisma.$executeRaw`UPDATE "Device" SET "createdAt" = "createdAt" + make_interval(days => ${days}::int), "updatedAt" = "updatedAt" + make_interval(days => ${days}::int)`,
    prisma.$executeRaw`UPDATE "DeviceEvent" SET "createdAt" = "createdAt" + make_interval(days => ${days}::int)`,
  ]);
  console.log(`✔ Demo data moved ${days} day(s) forward`);
}

/**
 * Removes the demo data from a database that is about to hold real records (DEMO_CLEANUP=true):
 * devices created by the demo technicians or the demo agent label (their history goes with them),
 * those technicians, the read-only demo account and the Culiacán branch if nothing else uses it.
 * Real users, devices and the catalog are never touched. Idempotent.
 */
export async function removeDemo(prisma: PrismaClient): Promise<void> {
  const technicians = await prisma.user.findMany({
    where: {
      role: 'TECHNICIAN',
      OR: DEMO_TECHNICIANS.map(([username, name]) => ({ username, name })),
    },
    select: { id: true },
  });
  const techIds = technicians.map((t) => t.id);
  const viewerName = (process.env.SEED_DEMO_USERNAME ?? 'demo').trim().toLowerCase();

  const [devices, , users, viewers] = await prisma.$transaction(async (tx) => {
    const devicesDeleted = await tx.device.deleteMany({
      where: {
        OR: [
          { createdById: { in: techIds } },
          { createdById: null, events: { some: { type: 'CREATED', actorLabel: AGENT_LABEL } } },
        ],
      },
    });
    // Events the demo technicians left on devices that are not demo ones (should be none).
    const eventsDetached = await tx.deviceEvent.updateMany({
      where: { actorUserId: { in: techIds } },
      data: { actorUserId: null, actorLabel: 'Usuario demo eliminado' },
    });
    const usersDeleted = await tx.user.deleteMany({ where: { id: { in: techIds } } });
    const viewersDeleted = await tx.user.deleteMany({ where: { username: viewerName, role: 'VIEWER' } });
    return [devicesDeleted.count, eventsDetached.count, usersDeleted.count, viewersDeleted.count];
  });

  const cln = await prisma.branch.findUnique({
    where: { code: 'CLN' },
    include: { _count: { select: { devices: true, users: true, agentKeys: true } } },
  });
  const removeBranch = cln && cln._count.devices + cln._count.users + cln._count.agentKeys === 0;
  if (removeBranch) await prisma.branch.delete({ where: { id: cln.id } });

  console.log(
    `✔ Demo cleanup: ${devices} devices, ${users} technicians, ${viewers} read-only account(s)` +
      (removeBranch ? ', branch CLN removed' : ''),
  );
}
