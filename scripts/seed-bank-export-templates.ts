// Phase 2 (demo slice): seeds `bank_export_templates` (§3) with three
// reference rows named in the design doc itself (§11 item 2: "Privatbank,
// Chase and mBank each accept a different column layout"). These are
// illustrative column layouts, not real specimens from those banks — the
// doc says real column layouts "cannot be authored without a specimen or
// a published spec". Nothing reads these rows yet; the batch exporter
// that would is Phase 4. Idempotent: re-running upserts by (bank, country,
// format) instead of duplicating rows. Run with `npm run seed:bank-templates`.

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

interface Template {
  bank: string;
  country: string;
  format: string;
  columnSpec: Array<{ column: string; source: string; transform?: string; maxLength?: number }>;
  delimiter?: string;
  dateFormat?: string;
  decimalSeparator?: string;
}

const TEMPLATES: Template[] = [
  {
    bank: 'PrivatBank',
    country: 'UA',
    format: 'csv',
    delimiter: ';',
    dateFormat: 'DD.MM.YYYY',
    decimalSeparator: ',',
    columnSpec: [
      { column: 'Дата', source: 'paymentDate', transform: 'date' },
      { column: 'Отримувач', source: 'creditorName', maxLength: 140 },
      { column: 'Код ЄДРПОУ', source: 'creditorTaxId' },
      { column: 'IBAN отримувача', source: 'creditorIban' },
      { column: 'Банк отримувача', source: 'creditorBankName' },
      { column: 'Сума', source: 'amount', transform: 'decimal' },
      { column: 'Призначення платежу', source: 'remittanceText', maxLength: 420 },
    ],
  },
  {
    bank: 'Chase',
    country: 'US',
    format: 'csv',
    delimiter: ',',
    dateFormat: 'MM/DD/YYYY',
    decimalSeparator: '.',
    columnSpec: [
      { column: 'Payment Date', source: 'paymentDate', transform: 'date' },
      { column: 'Beneficiary Name', source: 'creditorName', maxLength: 70 },
      { column: 'Beneficiary Account', source: 'creditorAccount' },
      { column: 'Routing Number', source: 'creditorBankCode' },
      { column: 'Amount', source: 'amount', transform: 'decimal' },
      { column: 'Currency', source: 'currency' },
      { column: 'Reference', source: 'remittanceReference', maxLength: 35 },
    ],
  },
  {
    bank: 'mBank',
    country: 'PL',
    format: 'csv',
    delimiter: ';',
    dateFormat: 'YYYY-MM-DD',
    decimalSeparator: ',',
    columnSpec: [
      { column: 'Data płatności', source: 'paymentDate', transform: 'date' },
      { column: 'Nazwa odbiorcy', source: 'creditorName', maxLength: 140 },
      { column: 'Numer rachunku (IBAN)', source: 'creditorIban' },
      { column: 'Kwota', source: 'amount', transform: 'decimal' },
      { column: 'Kod waluty', source: 'currency' },
      { column: 'Kod tytułu płatności', source: 'purposeCode' },
      { column: 'Tytuł płatności', source: 'remittanceText', maxLength: 140 },
    ],
  },
];

async function main() {
  for (const t of TEMPLATES) {
    await prisma.bankExportTemplate.upsert({
      where: { bank_country_format: { bank: t.bank, country: t.country, format: t.format } },
      create: {
        bank: t.bank,
        country: t.country,
        format: t.format,
        columnSpec: t.columnSpec,
        delimiter: t.delimiter,
        dateFormat: t.dateFormat,
        decimalSeparator: t.decimalSeparator,
      },
      update: {
        columnSpec: t.columnSpec,
        delimiter: t.delimiter,
        dateFormat: t.dateFormat,
        decimalSeparator: t.decimalSeparator,
      },
    });
  }
  console.log(`Seeded ${TEMPLATES.length} bank export templates.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
