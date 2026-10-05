// Generates 3 sample invoices as real PDFs with a genuine text layer
// (not scans), so the extractor in src/lib/extract.ts has something to
// read. Run with `npm run seed:invoices`.

import fs from 'fs';
import path from 'path';
import PDFDocument from 'pdfkit';

const OUT_DIR = path.join(process.cwd(), 'test-invoices');
const FONT = path.join(process.cwd(), 'assets', 'fonts', 'NotoSans.ttf');

interface Line {
  text: string;
  size?: number;
  gap?: number; // space after, in points
}

function renderInvoice(fileName: string, lines: Line[]): Promise<void> {
  return new Promise((resolve, reject) => {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    const doc = new PDFDocument({ margin: 56 });
    const dest = path.join(OUT_DIR, fileName);
    const stream = fs.createWriteStream(dest);
    doc.pipe(stream);
    doc.font(FONT);

    for (const line of lines) {
      doc.fontSize(line.size ?? 11).text(line.text, { lineGap: 2 });
      if (line.gap) doc.moveDown(line.gap / 12);
    }

    doc.end();
    stream.on('finish', () => resolve());
    stream.on('error', reject);
  });
}

async function main() {
  // 1) US vendor, USD, ABA routing + account number (no IBAN — US domestic wire)
  await renderInvoice('invoice-1-techsupply-usd.pdf', [
    { text: 'TechSupply Inc.', size: 18, gap: 4 },
    { text: '500 Market Street, Suite 900, San Francisco, CA 94105, USA', gap: 12 },

    { text: 'INVOICE', size: 14, gap: 10 },

    { text: 'Invoice Number: INV-2026-1042' },
    { text: 'Invoice Date: 03/14/2026' },
    { text: 'Due Date: 04/13/2026', gap: 10 },

    { text: 'Bill To: Provectus LLC, 340 Main Street, Los Angeles, CA, USA', gap: 10 },

    { text: 'From: TechSupply Inc.' },
    { text: 'Tax ID: 82-1234567', gap: 10 },

    { text: 'Description: Annual license renewal - DevOps monitoring platform, 1 seat pack (50 users)', gap: 14 },

    { text: 'Subtotal: $ 4,000.00' },
    { text: 'Sales Tax: $ 250.00' },
    { text: 'Total Due: $ 4,250.00', size: 13, gap: 14 },

    { text: 'Payment details', size: 12, gap: 6 },
    { text: 'Bank Name: First Continental Bank' },
    { text: 'Bank Address: 100 Market St, San Francisco, CA 94105, USA' },
    { text: 'Account Number: 0041239876' },
    { text: 'Routing Number (ABA): 121000358' },
    { text: 'SWIFT: FCBKUS6S' },
  ]);

  // 2) Latvian vendor, EUR, IBAN + SWIFT
  await renderInvoice('invoice-2-baltic-eur.pdf', [
    { text: 'Baltic Logistics SIA', size: 18, gap: 4 },
    { text: 'Balasta dambis 1a, Riga, LV-1048, Latvia', gap: 12 },

    { text: 'INVOICE / RĒĶINS', size: 14, gap: 10 },

    { text: 'Invoice Number: BL-0087/2026' },
    { text: 'Invoice Date: 15.02.2026' },
    { text: 'Due Date: 01.03.2026', gap: 10 },

    { text: 'Bill To: Provectus Europe GmbH, Warsaw, Poland', gap: 10 },

    { text: 'Vendor: Baltic Logistics SIA' },
    { text: 'VAT: LV40103123456', gap: 10 },

    { text: 'Description: Freight forwarding services for the February 2026 shipment batch', gap: 14 },

    { text: 'Total Due: € 7 380,00', size: 13, gap: 14 },

    { text: 'Payment details', size: 12, gap: 6 },
    { text: 'Bank Name: Swedbank AS' },
    { text: 'Bank Address: Balasta dambis 1a, Riga, LV-1048, Latvia' },
    { text: 'IBAN: LV80BANK0000435195001' },
    { text: 'SWIFT: HABALV22' },
  ]);

  // 3) Ukrainian vendor, UAH, Ukrainian-language labels, IBAN + MFO
  await renderInvoice('invoice-3-kyivenergobud-uah.pdf', [
    { text: 'ТОВ «Київенергобуд»', size: 18, gap: 4 },
    { text: 'м. Київ, вул. Грушевського, 1', gap: 12 },

    { text: 'РАХУНОК НА ОПЛАТУ', size: 14, gap: 10 },

    { text: 'Номер рахунку-фактури: RB-2026-0356' },
    { text: 'Дата рахунку: 05.01.2026' },
    { text: 'Термін оплати: 20.01.2026', gap: 10 },

    { text: 'Замовник: ТОВ «Провектус Україна»', gap: 10 },

    { text: 'Постачальник: ТОВ «Київенергобуд»' },
    { text: 'Код ЄДРПОУ: 39456781', gap: 10 },

    { text: 'Призначення платежу: Проєктні та будівельні роботи, лютий 2026 (поверх 3, офісний блок Б)', gap: 14 },

    { text: 'Сума до сплати: 128400,00 ₴', size: 13, gap: 14 },

    { text: 'Реквізити для оплати', size: 12, gap: 6 },
    { text: 'Банк отримувача: АТ КБ «ПриватБанк»' },
    { text: 'Адреса банку: м. Київ, вул. Грушевського, 1' },
    { text: 'IBAN: UA903052992990004149123456789' },
    { text: 'МФО: 305299' },
  ]);

  // 4) Same vendor and bank details as invoice 1 — demonstrates the
  // beneficiary registry's MATCHED status (a routine repeat payment).
  await renderInvoice('invoice-4-techsupply-usd-repeat.pdf', [
    { text: 'TechSupply Inc.', size: 18, gap: 4 },
    { text: '500 Market Street, Suite 900, San Francisco, CA 94105, USA', gap: 12 },

    { text: 'INVOICE', size: 14, gap: 10 },

    { text: 'Invoice Number: INV-2026-1067' },
    { text: 'Invoice Date: 04/10/2026' },
    { text: 'Due Date: 05/10/2026', gap: 10 },

    { text: 'Bill To: Provectus LLC, 340 Main Street, Los Angeles, CA, USA', gap: 10 },

    { text: 'From: TechSupply Inc.' },
    { text: 'Tax ID: 82-1234567', gap: 10 },

    { text: 'Description: Monthly support and maintenance, April 2026', gap: 14 },

    { text: 'Total Due: $ 1,150.00', size: 13, gap: 14 },

    { text: 'Payment details', size: 12, gap: 6 },
    { text: 'Bank Name: First Continental Bank' },
    { text: 'Bank Address: 100 Market St, San Francisco, CA 94105, USA' },
    { text: 'Account Number: 0041239876' },
    { text: 'Routing Number (ABA): 121000358' },
    { text: 'SWIFT: FCBKUS6S' },
  ]);

  // 5) Same vendor as invoice 1, but the bank details have changed to a
  // different bank in a different country, with a checksum-invalid IBAN —
  // demonstrates the registry's MISMATCH status (a possible "vendor's
  // account was compromised" signal) together with the payment
  // instruction's IBAN checksum validation catching a malformed value.
  await renderInvoice('invoice-5-techsupply-usd-changed-bank.pdf', [
    { text: 'TechSupply Inc.', size: 18, gap: 4 },
    { text: '500 Market Street, Suite 900, San Francisco, CA 94105, USA', gap: 12 },

    { text: 'INVOICE', size: 14, gap: 10 },

    { text: 'Invoice Number: INV-2026-1099' },
    { text: 'Invoice Date: 05/02/2026' },
    { text: 'Due Date: 06/02/2026', gap: 10 },

    { text: 'Bill To: Provectus LLC, 340 Main Street, Los Angeles, CA, USA', gap: 10 },

    { text: 'From: TechSupply Inc.' },
    { text: 'Tax ID: 82-1234567', gap: 10 },

    { text: 'Description: Quarterly support renewal', gap: 14 },

    { text: 'Total Due: $ 3,100.00', size: 13, gap: 14 },

    { text: 'Payment details (updated)', size: 12, gap: 6 },
    { text: 'Bank Name: Meridian Overseas Bank' },
    { text: 'Bank Address: 12 Kyriakos Matsis Ave, Nicosia, Cyprus' },
    { text: 'IBAN: CY21002001950000357001234599' },
    { text: 'SWIFT: MEROCY2N' },
  ]);

  // 6) New vendor, USD, amount at/above the §6a second-verifier threshold
  // ($10,000) — demonstrates that a NEW beneficiary this large needs two
  // independent Vendor Administrators to verify before approval, not one.
  await renderInvoice('invoice-6-highland-usd-large.pdf', [
    { text: 'Highland Industrial Partners LLC', size: 18, gap: 4 },
    { text: '77 Foundry Row, Pittsburgh, PA 15222, USA', gap: 12 },

    { text: 'INVOICE', size: 14, gap: 10 },

    { text: 'Invoice Number: HIP-2026-0231' },
    { text: 'Invoice Date: 06/01/2026' },
    { text: 'Due Date: 07/01/2026', gap: 10 },

    { text: 'Bill To: Provectus LLC, 340 Main Street, Los Angeles, CA, USA', gap: 10 },

    { text: 'From: Highland Industrial Partners LLC' },
    { text: 'Tax ID: 25-7788990', gap: 10 },

    { text: 'Description: Data center hardware refresh - phase 1 procurement', gap: 14 },

    { text: 'Total Due: $ 18,500.00', size: 13, gap: 14 },

    { text: 'Payment details', size: 12, gap: 6 },
    { text: 'Bank Name: Keystone Commercial Bank' },
    { text: 'Bank Address: 400 Grant St, Pittsburgh, PA 15219, USA' },
    { text: 'Account Number: 0067741203' },
    { text: 'Routing Number (ABA): 043000261' },
    { text: 'SWIFT: KCBKUS44' },
  ]);

  console.log(`Done: 6 test invoices saved to ${OUT_DIR}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
