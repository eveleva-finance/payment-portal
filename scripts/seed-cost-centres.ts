// Phase 3 (demo slice): seeds the first two cost centres. More are added
// through the portal (/cost-centres) as the department list grows — these
// two are just a starting point, not a hardcoded ceiling. Idempotent:
// re-running upserts by name instead of duplicating rows. Run with
// `npm run seed:cost-centres`.
//
// Owner names reuse the two names already seeded in src/lib/roles.ts as
// RESTRICTED_ROLE_HOLDERS (placeholder budget-owner/CFO/payment_ops
// names for the segregation-of-duties check) — they were always meant to
// be real budget owners, not just names in a list.

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const COST_CENTRES = [
  { name: 'IT', ownerName: 'Avery Chen' },
  { name: 'Legal', ownerName: 'Morgan Reyes' },
];

async function main() {
  for (const cc of COST_CENTRES) {
    await prisma.costCentre.upsert({
      where: { name: cc.name },
      create: cc,
      update: { ownerName: cc.ownerName },
    });
  }
  console.log(`Seeded ${COST_CENTRES.length} cost centres.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
