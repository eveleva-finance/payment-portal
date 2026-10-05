// Phase 2 (demo slice): §11 item 6 — "Do Ukrainian or Polish payments
// require a structured purpose-of-payment code, and from which list?" is an
// open design question the doc leaves for Finance to confirm; these code
// lists are illustrative placeholders standing in for the real NBU
// payment-purpose classifier (Ukraine) and its Polish equivalent, not an
// authoritative source. Seeded for UAH and PLN only — every other currency
// has no structured code requirement in this demo.

export interface PurposeCode {
  code: string;
  label: string;
}

export const PURPOSE_CODES_BY_CURRENCY: Record<string, PurposeCode[]> = {
  UAH: [
    { code: '001', label: 'Payment for goods' },
    { code: '002', label: 'Payment for services rendered' },
    { code: '003', label: 'Payment under a works contract' },
    { code: '004', label: 'Rent / lease payment' },
    { code: '005', label: 'Royalty / IP licensing payment' },
  ],
  PLN: [
    { code: 'GDS', label: 'Payment for goods' },
    { code: 'SCVE', label: 'Payment for services rendered' },
    { code: 'RENT', label: 'Rent / lease payment' },
    { code: 'ROYA', label: 'Royalty / IP licensing payment' },
  ],
};

export function requiresPurposeCode(currency: string | null | undefined): boolean {
  if (!currency) return false;
  return currency.toUpperCase() in PURPOSE_CODES_BY_CURRENCY;
}

export function isValidPurposeCode(currency: string, code: string): boolean {
  const codes = PURPOSE_CODES_BY_CURRENCY[currency.toUpperCase()];
  return !!codes?.some((c) => c.code === code);
}
