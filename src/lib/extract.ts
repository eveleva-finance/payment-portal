// Invoice field extraction — text-layer parsing only, no OCR, no paid AI.
//
// The design doc (§2, §12) calls for a text-layer / OCR / vision-model
// pipeline with per-field confidence. This demo implements the free,
// no-AI slice of that: pdfjs-dist pulls the text layer out of a digital
// PDF, and a set of label-driven heuristics (English + Ukrainian/Russian
// label synonyms, since §11 item 5 flags invoice language as an open
// question) pulls out the fields the confirmation screen pre-fills.
//
// Labels are matched as plain lower-cased substrings rather than regexes:
// Ukrainian/Russian words change their ending by grammatical case
// ("рахунок" / "рахунку" / "рахунка"), which a hand-rolled Cyrillic regex
// gets wrong more often than a short list of literal phrases does.
//
// Anything not found is left null and shown to the requester as
// "not recognized" — extraction never invents a value.
//
// Previously used `pdf-parse`, which wraps a frozen 2017-era build of
// pdf.js. That build threw `FormatError: bad XRef entry` on at least one
// production host (Render) for a PDF that parsed fine everywhere else —
// an environment-specific failure in code nobody maintains anymore.
// Switched to `pdfjs-dist` (the actively maintained upstream project)
// directly, run through Node's own ESM loader rather than a third-party
// wrapper.

import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

export interface ExtractedFields {
  invoiceNumber: string | null;
  invoiceDate: string | null; // ISO yyyy-mm-dd
  dueDate: string | null;
  vendorName: string | null;
  vendorTaxId: string | null;
  vendorIban: string | null;
  vendorAccountNumber: string | null;
  vendorSwift: string | null;
  vendorBankCode: string | null;
  vendorBankName: string | null;
  vendorBankAddress: string | null;
  amount: string | null; // decimal string
  currency: string | null;
  description: string | null;
}

export type Confidence = Record<keyof ExtractedFields, number>;

export interface ExtractionResult {
  text: string;
  fields: ExtractedFields;
  confidence: Confidence;
}

// Joins text items into lines the same way the old pdf-parse wrapper did:
// items sharing a page's text-item Y coordinate are one line, a changed Y
// starts a new one. The label matching below depends on this line shape.
export async function extractPdfText(buffer: Buffer): Promise<string> {
  const loadingTask = getDocument({
    data: new Uint8Array(buffer),
    useWorkerFetch: false,
    useSystemFonts: true,
  });
  const doc = await loadingTask.promise;

  let text = '';
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    let lastY: number | undefined;
    for (const item of content.items) {
      if (!('str' in item)) continue;
      const y = item.transform[5];
      text += lastY === undefined || lastY === y ? item.str : `\n${item.str}`;
      lastY = y;
    }
    text += '\n\n';
  }
  return text;
}

const CURRENCY_SYMBOLS: Record<string, string> = {
  '$': 'USD',
  'USD': 'USD',
  '€': 'EUR',
  'EUR': 'EUR',
  '₴': 'UAH',
  'UAH': 'UAH',
  'грн': 'UAH',
  'zł': 'PLN',
  'PLN': 'PLN',
  '£': 'GBP',
  'GBP': 'GBP',
  'CAD': 'CAD',
  'RUB': 'RUB',
  '₽': 'RUB',
};

// label -> field. Matched as a lower-cased substring against each line, in
// the order given (first match per field wins). English, Ukrainian and
// Russian phrasing side by side since which languages appear across the
// six entities' invoices is an open question in the design doc (§11.5).
const LABELS: Array<{ field: keyof ExtractedFields; phrases: string[] }> = [
  {
    field: 'invoiceNumber',
    phrases: [
      'invoice no', 'invoice number', 'invoice #', 'inv no', 'inv #', 'inv#',
      'номер рахунку-фактури', 'рахунок-фактура №', '№ рахунку-фактури',
      'номер рахунка', 'счет №', 'счёт №', 'акт-рахунок №', 'акт-рахунок no',
    ],
  },
  {
    field: 'invoiceDate',
    phrases: [
      'invoice date', 'date of issue', 'date of invoice', 'bill date', 'billing date',
      'дата рахунку', 'дата рахунка', 'дата виставлення', 'дата счета',
      // Not a date label by itself, but Ukrainian "Акт-Рахунок" documents
      // often print the date glued onto this "place of execution" line with
      // no separator at all; parseDate searches for a date pattern anywhere
      // in the remainder, so it still finds it.
      'місце складання',
    ],
  },
  {
    field: 'dueDate',
    phrases: ['payment due', 'due date', 'pay before', 'термін оплати', 'срок оплаты'],
  },
  {
    field: 'vendorName',
    phrases: [
      'from', 'vendor', 'seller', 'bill from', 'issued by', 'remit to', 'beneficiary name',
      'постачальник', 'продавец',
    ],
  },
  {
    field: 'vendorTaxId',
    phrases: ['tax id', 'vat no', 'vat number', 'vat:', 'код єдрпоу', 'єдрпоу', 'эдрпоу', 'инн'],
  },
  { field: 'vendorIban', phrases: ['clabe / iban', 'clabe', 'iban'] },
  { field: 'vendorSwift', phrases: ['swift', 'bic'] },
  {
    field: 'vendorBankCode',
    phrases: ['routing number', 'routing #', 'routing:', 'aba', 'sort code', 'мфо'],
  },
  {
    field: 'vendorAccountNumber',
    phrases: [
      'account no', 'account number', 'account #', 'acct no', 'acct #', 'acct#', 'a/c',
      'рахунок отримувача', 'р/с',
    ],
  },
  {
    field: 'vendorBankName',
    phrases: ['bank name', 'bank:', 'банк отримувача', 'банк:'],
  },
  {
    field: 'vendorBankAddress',
    phrases: ['bank address', 'адреса банку', 'адрес банка'],
  },
  {
    field: 'amount',
    phrases: [
      'grand total', 'total due', 'amount due', 'balance due', 'amount payable',
      'invoice total', 'total amount', 'please pay', 'total:', 'total',
      'сума до сплати', 'всього до сплати', 'разом до сплати', 'до сплати', 'итого',
      'рекомендований аванс',
    ],
  },
  {
    field: 'description',
    phrases: ['description:', 'purpose of payment', 'for:', 'призначення платежу', 'назначение платежа'],
  },
];

function normalizeLine(line: string): string {
  return line.replace(/\s+/g, ' ').trim();
}

// A line counts as "labelled X" only when it *starts* with the phrase
// (after trimming) — matching anywhere in the line would let "Subtotal:"
// match the "total:" phrase meant for "Total Due:". Returns whatever
// follows the phrase, minus a leading colon/dash/№, or null if the line
// doesn't start with it.
function valueAfterLabel(line: string, phrase: string): string | null {
  const lower = line.toLowerCase();
  if (!lower.startsWith(phrase)) return null;
  const rest = line.slice(phrase.length);
  // Strips separators, one optional parenthetical aside, and one optional
  // "/ AliasLabel" second name right after the label — e.g.
  // "Routing Number (ABA): 121000358" -> "121000358", and
  // "SWIFT / BIC: CHFGUS44021" -> "CHFGUS44021" rather than "/ BIC: ...".
  const sep = '[\\s:№#\\-–—]*';
  const strip = new RegExp(`^${sep}(\\([^)]*\\))?${sep}(/${sep}[A-Za-zА-Яа-яЁёІіЇїЄєҐґ]+)?${sep}`);
  return normalizeLine(rest.replace(strip, ''));
}

function parseAmountAndCurrency(raw: string): { amount: string | null; currency: string | null } {
  const cleaned = raw.trim();
  let currency: string | null = null;
  for (const [sym, code] of Object.entries(CURRENCY_SYMBOLS)) {
    if (cleaned.includes(sym)) {
      currency = code;
      break;
    }
  }
  const numberMatch = cleaned.match(/[\d][\d ,]*[.,]?\d*/);
  if (!numberMatch) return { amount: null, currency };
  const numeric = numberMatch[0].replace(/\s/g, '');
  // A comma followed by exactly three digits then a non-digit/end is a
  // thousands separator ("1,234"); otherwise it's a decimal comma ("7380,00").
  const withoutThousands = numeric.replace(/,(?=\d{3}(\D|$))/g, '');
  const normalized = withoutThousands.replace(',', '.');
  const value = Number.parseFloat(normalized);
  if (Number.isNaN(value)) return { amount: null, currency };
  return { amount: value.toFixed(2), currency };
}

function parseDate(raw: string): string | null {
  const cleaned = raw.trim();
  let m = cleaned.match(/(\d{4})-(\d{2})-(\d{2})/); // ISO
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = cleaned.match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/); // day.month.year (EU/UA style)
  if (m) {
    const [, d, mo, y] = m;
    return `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  m = cleaned.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/); // ambiguous: MM/DD (US) vs DD/MM
  if (m) {
    const [, a, b, y] = m;
    const first = Number.parseInt(a, 10);
    const second = Number.parseInt(b, 10);
    // Default to the US convention (month/day), but when the first number
    // can't possibly be a month (>12), it must be the day instead — e.g.
    // "24/09/2026" is unambiguously day/month even on a US-issued invoice.
    const [mo, d] = first > 12 && second <= 12 ? [b, a] : [a, b];
    return `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  const months = [
    'january', 'february', 'march', 'april', 'may', 'june',
    'july', 'august', 'september', 'october', 'november', 'december',
  ];
  m = cleaned.match(/(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/); // 14 March 2026
  if (m) {
    const idx = months.indexOf(m[2].toLowerCase());
    if (idx >= 0) {
      return `${m[3]}-${String(idx + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    }
  }
  m = cleaned.match(/([A-Za-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/); // March 14, 2026 (US style)
  if (m) {
    const idx = months.indexOf(m[1].toLowerCase());
    if (idx >= 0) {
      return `${m[3]}-${String(idx + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}`;
    }
  }
  return null;
}

function scanIban(text: string): string | null {
  const m = text.match(/\b([A-Z]{2}\d{2}[A-Z0-9]{10,30})\b/);
  return m ? m[1] : null;
}

function scanSwift(text: string): string | null {
  const m = text.match(/\b([A-Z]{4}[A-Z]{2}[A-Z0-9]{2}(?:[A-Z0-9]{3})?)\b/);
  return m ? m[1] : null;
}

// Catches a bare "Invoice <number>" heading with no No./#/colon separator
// at all (common: "Invoice RES-9662 U"). Only accepted when the token right
// after "invoice" contains a digit — "Invoice Date"/"Invoice Total"/
// "Invoice To" never do, so this can't shadow those.
function scanBareInvoiceNumber(lines: string[]): string | null {
  for (const line of lines) {
    const m = line.match(/^invoice\s+(\S.*)$/i);
    if (!m) continue;
    const rest = m[1].trim();
    const firstToken = rest.split(/\s+/)[0];
    if (/\d/.test(firstToken)) return rest;
  }
  return null;
}

export function extractFields(text: string): { fields: ExtractedFields; confidence: Confidence } {
  const lines = text.split(/\r?\n/).map(normalizeLine).filter(Boolean);

  const fields: ExtractedFields = {
    invoiceNumber: null,
    invoiceDate: null,
    dueDate: null,
    vendorName: null,
    vendorTaxId: null,
    vendorIban: null,
    vendorAccountNumber: null,
    vendorSwift: null,
    vendorBankCode: null,
    vendorBankName: null,
    vendorBankAddress: null,
    amount: null,
    currency: null,
    description: null,
  };
  const confidence = Object.fromEntries(Object.keys(fields).map((k) => [k, 0])) as Confidence;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (const { field, phrases } of LABELS) {
      if (fields[field]) continue;
      const phrase = phrases.find((p) => line.toLowerCase().startsWith(p));
      if (!phrase) continue;

      let value = valueAfterLabel(line, phrase);
      let sourceConfidence = 0.9;
      if (!value && lines[i + 1]) {
        value = lines[i + 1];
        sourceConfidence = 0.7; // label and value on separate lines: a bit less certain
      }
      if (!value) continue;

      if (field === 'amount') {
        const { amount, currency } = parseAmountAndCurrency(value);
        if (amount) {
          fields.amount = amount;
          confidence.amount = sourceConfidence;
          if (currency && !fields.currency) {
            fields.currency = currency;
            confidence.currency = sourceConfidence;
          }
        }
      } else if (field === 'invoiceDate' || field === 'dueDate') {
        const date = parseDate(value);
        if (date) {
          fields[field] = date;
          confidence[field] = sourceConfidence;
        }
      } else {
        fields[field] = value;
        confidence[field] = sourceConfidence;
      }
    }
  }

  // Fallback for vendor name: many real invoices print the issuing
  // company as the very first line of the page (a letterhead), with no
  // "From:"/"Vendor:" label at all. Low confidence since it's a guess,
  // not a label match, and skipped for generic document headings and
  // section/address headers, which a real letterhead line never is.
  if (!fields.vendorName && lines[0]) {
    const genericHeadings = [
      'invoice', 'tax invoice', 'receipt', 'bill', 'statement', 'invoice/receipt',
      'shipping address', 'billing address', 'bill to', 'ship to', 'sold to',
      'remit to', 'invoice to', 'customer', 'page',
    ];
    const firstLine = lines[0];
    const looksLikeHeading = genericHeadings.some((h) => firstLine.toLowerCase().startsWith(h));
    if (!looksLikeHeading && firstLine.length >= 3 && firstLine.length <= 80) {
      fields.vendorName = firstLine;
      confidence.vendorName = 0.3;
    }
  }

  if (!fields.invoiceNumber) {
    const bare = scanBareInvoiceNumber(lines);
    if (bare) {
      fields.invoiceNumber = bare;
      confidence.invoiceNumber = 0.5;
    }
  }

  // Fallback full-text scans for the two fields with a reliable fixed
  // shape, in case the label and value weren't on adjacent lines.
  if (!fields.vendorIban) {
    const iban = scanIban(text);
    if (iban) {
      fields.vendorIban = iban;
      confidence.vendorIban = 0.6;
    }
  }
  if (!fields.vendorSwift) {
    const swift = scanSwift(text);
    if (swift) {
      fields.vendorSwift = swift;
      confidence.vendorSwift = 0.5;
    }
  }
  if (!fields.currency && fields.amount) {
    for (const [sym, code] of Object.entries(CURRENCY_SYMBOLS)) {
      if (text.includes(sym)) {
        fields.currency = code;
        confidence.currency = 0.4;
        break;
      }
    }
  }

  return { fields, confidence };
}

export async function extractInvoice(buffer: Buffer): Promise<ExtractionResult> {
  const text = await extractPdfText(buffer);
  const { fields, confidence } = extractFields(text);
  return { text, fields, confidence };
}
