/**
 * Idempotent seed: safe to run on every start. It creates what is missing and never
 * overwrites data an admin may have changed (passwords, names, catalog edits).
 */
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, type DeviceType } from '../src/generated/prisma/client.js';
import { hashPassword } from '../src/auth/password.js';
import { loadEnvFile } from '../src/config/env.js';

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

    const username = (process.env.SEED_ADMIN_USERNAME ?? 'admin').trim().toLowerCase();
    const existing = await prisma.user.findUnique({ where: { username } });
    if (existing) {
      console.log(`✔ Admin "${username}" already exists (left untouched)`);
    } else {
      const password = process.env.SEED_ADMIN_PASSWORD ?? '';
      if (password.length < 8) {
        throw new Error('SEED_ADMIN_PASSWORD must be set (min. 8 characters) to create the first admin');
      }
      await prisma.user.create({
        data: {
          username,
          name: process.env.SEED_ADMIN_NAME ?? 'Administrador',
          role: 'ADMIN',
          branchId: branch.id,
          passwordHash: await hashPassword(password),
        },
      });
      console.log(`✔ Admin "${username}" created`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err: unknown) => {
  console.error('✖ Seed failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
