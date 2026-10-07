import type { RequestStatus, BeneficiaryStatus, ValidationStatus } from '@prisma/client';

export const STATUS_LABELS: Record<RequestStatus, string> = {
  EXTRACTING: 'Extracting',
  AWAITING_CONFIRMATION: 'Awaiting Confirmation',
  OWNER_APPROVAL: 'Owner Approval',
  FC_REVIEW: 'FC Review',
  CFO_DECISION: 'CFO Decision',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
};

export const BENEFICIARY_STATUS_LABELS: Record<BeneficiaryStatus, string> = {
  NEW: 'New vendor — not yet verified',
  MATCHED: "Matches this vendor's verified record",
  MISMATCH: 'Bank details changed since last payment',
};

export const VALIDATION_STATUS_LABELS: Record<ValidationStatus, string> = {
  VALID: 'Valid',
  INVALID: 'Invalid',
  NOT_CHECKED: 'No checksum available for this rail',
};

export const EVENT_LABELS: Record<string, string> = {
  invoice_attached: 'Invoice uploaded',
  no_invoice_selected: 'No-invoice route selected (§9a)',
  extraction_completed: 'Fields extracted',
  field_changed: 'Fields edited by requester',
  recoded: 'Re-coded to a different cost centre by the FC',
  confirmed: 'Requester confirmed the request',
  owner_approved: 'Budget owner approved the request',
  owner_rejected: 'Budget owner rejected the request',
  owner_returned: 'Returned to requester by the budget owner',
  passed_to_cfo: 'Financial Controller passed the request to the CFO',
  cfo_released: 'CFO released the payment',
  cfo_approved: 'CFO approved the request',
  cfo_rejected: 'CFO rejected the request',
  cfo_returned: 'Returned to requester by the CFO',
  approved: 'Request approved',
  rejected: 'Request rejected',
  returned: 'Returned to requester for correction',
  beneficiary_matched: 'Beneficiary matched against registry',
  beneficiary_verified: 'Beneficiary verified',
  beneficiary_second_verified: 'Beneficiary second-verified',
  payment_instruction_built: 'Payment instruction built',
};

export function eventLabel(eventType: string): string {
  return EVENT_LABELS[eventType] ?? eventType;
}

export function formatMoney(amount: string | number | null | undefined, currency: string | null | undefined): string {
  if (amount === null || amount === undefined) return '—';
  const n = typeof amount === 'string' ? Number.parseFloat(amount) : amount;
  if (Number.isNaN(n)) return '—';
  const formatted = n.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return currency ? `${formatted} ${currency}` : formatted;
}

export function formatDate(value: Date | string | null | undefined): string {
  if (!value) return '—';
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB');
}

export function formatDateTime(value: Date | string | null | undefined): string {
  if (!value) return '—';
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-GB');
}

export function confidenceClass(value: number | undefined | null): string {
  if (value === undefined || value === null || value === 0) return 'conf-none';
  if (value >= 0.75) return 'conf-high';
  if (value >= 0.5) return 'conf-mid';
  return 'conf-low';
}

export function confidenceLabel(value: number | undefined | null): string {
  if (value === undefined || value === null || value === 0) return 'not recognized';
  if (value >= 0.75) return 'confident';
  if (value >= 0.5) return 'uncertain';
  return 'weak';
}
