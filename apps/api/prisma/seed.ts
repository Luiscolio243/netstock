/**
 * Idempotent seed: safe to run on every start. It creates what is missing and never
 * overwrites data an admin may have changed (passwords, names, catalog edits).
 */
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, type DeviceType } from '../src/generated/prisma/client.js';
import { hashPassword } from '../src/auth/password.js';
import { loadEnvFile } from '../src/config/env.js';
import { removeDemo, seedDemo } from './demo.js';

loadEnvFile();

const CATALOG: Array<{
  brand: string;
  models: Array<{ name: string; type: DeviceType; aliases?: string[] }>;
}> = [
  // Exact ONU models can be added later from Admin → Catálogo.
  { brand: 'Cdata', models: [{ name: 'ONU genérica', type: 'ONU' }] },
  { brand: 'Tenda', models: [{ name: 'ONU genérica', type: 'ONU' }] },
  {
    brand: 'MikroTik',
    models: [
      // Aliases are the board names RouterOS reports in /system routerboard (used by the agent, phase 3).
      { name: 'LHG 5', type: 'ROUTER', aliases: ['RBLHG-5nD', 'RBLHG-5HPnD'] },
      { name: 'RB951Ui-2HnD', type: 'ROUTER', aliases: ['RB951Ui-2HnD', 'RB951'] },
    ],
  },
];

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

  try {
    const branchCode = (process.env.SEED_BRANCH_CODE ?? 'LMM').toUpperCase();
    const branch = await prisma.branch.upsert({
      where: { code: branchCode },
      update: {},
      create: { code: branchCode, name: process.env.SEED_BRANCH_NAME ?? 'Los Mochis' },
    });
    console.log(`✔ Branch: ${branch.name} (${branch.code})`);

    for (const entry of CATALOG) {
      const brand = await prisma.brand.upsert({
        where: { name: entry.brand },
        update: {},
        create: { name: entry.brand },
      });
      for (const model of entry.models) {
        await prisma.deviceModel.upsert({
          where: { brandId_name: { brandId: brand.id, name: model.name } },
          update: {},
          create: { brandId: brand.id, name: model.name, type: model.type, aliases: model.aliases ?? [] },
        });
      }
    }
    console.log(`✔ Catalog: ${CATALOG.map((c) => c.brand).join(', ')}`);

    await ensureUser(prisma, {
      role: 'ADMIN',
      username: process.env.SEED_ADMIN_USERNAME ?? 'admin',
      name: process.env.SEED_ADMIN_NAME ?? 'Administrador',
      password: process.env.SEED_ADMIN_PASSWORD,
      branchId: branch.id,
      required: true,
    });
    // Optional test technician: skipped when SEED_TECH_PASSWORD is empty (e.g. in production).
    await ensureUser(prisma, {
      role: 'TECHNICIAN',
      username: process.env.SEED_TECH_USERNAME ?? 'tecnico',
      name: process.env.SEED_TECH_NAME ?? 'Técnico de prueba',
      password: process.env.SEED_TECH_PASSWORD,
      branchId: branch.id,
      required: false,
    });

    const demo = process.env.DEMO_SEED === 'true' || process.argv.includes('--demo');
    const cleanup = process.env.DEMO_CLEANUP === 'true';
    if (demo && cleanup) throw new Error('DEMO_SEED and DEMO_CLEANUP cannot both be true');
    // Public demo only: read-only account and sample devices (DEMO_SEED=true or --demo).
    if (demo) await seedDemo(prisma);
    // Turning a demo database into a real one: drop the sample data (DEMO_CLEANUP=true).
    if (cleanup) await removeDemo(prisma);
  } finally {
    await prisma.$disconnect();
  }
}

interface SeedUser {
  role: 'ADMIN' | 'TECHNICIAN';
  username: string;
  name: string;
  password: string | undefined;
  branchId: string;
  /** Required users make the seed fail when their password is missing. */
  required: boolean;
}

/** Creates the user only if the username is free; never overwrites an existing account. */
async function ensureUser(prisma: PrismaClient, user: SeedUser): Promise<void> {
  const username = user.username.trim().toLowerCase();
  const label = user.role === 'ADMIN' ? 'Admin' : 'Technician';
  if (await prisma.user.findUnique({ where: { username } })) {
    console.log(`✔ ${label} "${username}" already exists (left untouched)`);
    return;
  }
  const password = user.password ?? '';
  if (password.length < 8) {
    if (user.required)
      throw new Error(`Password for ${label.toLowerCase()} "${username}" must be set (min. 8 characters)`);
    console.log(`- ${label} skipped (no password configured)`);
    return;
  }
  await prisma.user.create({
    data: {
      username,
      name: user.name,
      role: user.role,
      branchId: user.branchId,
      passwordHash: await hashPassword(password),
    },
  });
  console.log(`✔ ${label} "${username}" created`);
}

main().catch((err: unknown) => {
  console.error('✖ Seed failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
