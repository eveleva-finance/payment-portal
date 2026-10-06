// §9a "A closed list of reasons": the requester picks from a Finance-
// maintained list and cannot type a free-text reason instead — same
// hardcoded-seed pattern as src/lib/paymentMeans.ts and
// src/lib/purposeCodes.ts rather than an editable admin screen.
//
// The full design also tracks `requires_document` per reason (a substitute
// file that itself runs through extraction) — this demo has no
// evidence/substitute-document upload flow anywhere yet (see the
// beneficiary registry's and mandates' own disclosed gaps), so
// `requiresDocument` is shown for information only and isn't gated;
// `requiresNote` (the "Other" reason only) is the one requirement actually
// enforced, at confirmation.
export interface NoInvoiceReason {
  code: string;
  label: string;
  requiresDocument: boolean;
  requiresNote: boolean;
}

export const NO_INVOICE_REASONS: NoInvoiceReason[] = [
  {
    code: 'prepayment',
    label: 'Prepayment or advance against a contract',
    requiresDocument: true,
    requiresNote: false,
  },
  { code: 'deposit', label: 'Deposit or security payment', requiresDocument: true, requiresNote: false },
  {
    code: 'statutory',
    label: 'Statutory, tax or customs payment',
    requiresDocument: true,
    requiresNote: false,
  },
  { code: 'bank_charge', label: 'Bank charge or fee', requiresDocument: false, requiresNote: false },
  { code: 'court_fee', label: 'Court, notary or registry fee', requiresDocument: false, requiresNote: false },
  {
    code: 'post_payment_invoice',
    label: 'Supplier invoices only after payment',
    requiresDocument: false,
    requiresNote: false,
  },
  {
    code: 'other',
    label: "Other, with the FC's prior agreement",
    requiresDocument: false,
    requiresNote: true,
  },
];

export function findNoInvoiceReason(code: string | null | undefined): NoInvoiceReason | undefined {
  return NO_INVOICE_REASONS.find((r) => r.code === code);
}
