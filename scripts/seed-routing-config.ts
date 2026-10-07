// Phase 3 (demo slice): seeds the routing_config table from the key list in
// src/lib/routingConfig.ts (§3's seeded set) and writes the initial
// config_versions row (id 1) everything else's diff is measured against.
// Idempotent: re-running only fills in keys that don't have a row yet — an
// edit already made through the portal is never overwritten by reseeding.
// Run with `npm run seed:routing-config`.

import { Prisma, PrismaClient } from '@prisma/client';
import { ROUTING_CONFIG_KEYS } from '../src/lib/routingConfig';

const prisma = new PrismaClient();

async function main() {
  const existing = await prisma.configVersion.findFirst({ orderBy: { id: 'asc' } });
  const missing = [];
  for (const def of ROUTING_CONFIG_KEYS) {
    const row = await prisma.routingConfig.findUnique({ where: { key: def.key } });
    if (row) continue;
    missing.push(def);
    await prisma.routingConfig.create({
      data: {
        key: def.key,
        value: def.seeded === null ? Prisma.JsonNull : (def.seeded as Prisma.InputJsonValue),
        updatedBy: 'system',
      },
    });
  }

  if (!existing && missing.length) {
    const diff = Object.fromEntries(missing.map((def) => [def.key, { from: null, to: def.seeded }]));
    await prisma.configVersion.create({
      data: {
        changedBy: 'system',
        reason: 'Initial seed from payment-request-portal-design.md §3',
        diff: diff as Prisma.InputJsonValue,
      },
    });
  }

  console.log(`Seeded ${missing.length} routing_config key(s) (${ROUTING_CONFIG_KEYS.length} total defined).`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
