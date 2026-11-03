// Phase 3 (demo slice): seeds the first two cost centres. More are added
// through the portal (/cost-centres) as the department list grows — these
// two are just a starting point, not a hardcoded ceiling. Runs on every
// boot (`npm run start`), so it only creates a missing row and never
// touches an existing one — an owner assigned in the portal must survive
// a restart. The owner names are placeholders until a Super Admin assigns
// real Budget Owner accounts.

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
      update: {},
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
