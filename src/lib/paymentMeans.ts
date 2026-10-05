// Phase 2 (demo slice): a stand-in for §3's `payment_means` table —
// "payer_entity_id, country_id, currency, cost_centre_id, bank_account_label,
// rail, cutoff_days, priority, active. First match by priority wins." This
// demo has no payer-entity or cost-centre model, so the match key is
// simplified to currency alone, with one row per currency instead of a
// priority-ordered list. CAD is seeded inactive, mirroring §11 item 4's open
// question ("Is CAD in active use?") — a request in a currency with no
// active row cannot reach Approved, same as the full design's "no active
// payment_means row, no request through this entity" rule.

export type Rail = 'wire' | 'sepa' | 'local' | 'card';

export interface PaymentMeansRow {
  currency: string;
  rail: Rail;
  label: string;
  active: boolean;
}

export const PAYMENT_MEANS: PaymentMeansRow[] = [
  { currency: 'USD', rail: 'wire', label: 'US wire / ACH', active: true },
  { currency: 'EUR', rail: 'sepa', label: 'SEPA credit transfer', active: true },
  { currency: 'UAH', rail: 'local', label: 'Ukraine local rail (IBAN + EDRPOU)', active: true },
  { currency: 'PLN', rail: 'local', label: 'Poland local rail', active: true },
  { currency: 'GBP', rail: 'wire', label: 'UK wire', active: true },
  { currency: 'CAD', rail: 'wire', label: 'Canada wire — not yet confirmed active', active: false },
];

export interface PaymentMeansResolution {
  rail: Rail | null;
  label: string | null;
  active: boolean;
}

export function resolvePaymentMeans(currency: string | null | undefined): PaymentMeansResolution {
  if (!currency) return { rail: null, label: null, active: false };
  const row = PAYMENT_MEANS.find((r) => r.currency === currency.toUpperCase());
  if (!row) return { rail: null, label: null, active: false };
  return { rail: row.rail, label: row.label, active: row.active };
}
