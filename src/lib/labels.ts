import type { RequestStatus } from '@prisma/client';

export const STATUS_LABELS: Record<RequestStatus, string> = {
  EXTRACTING: 'Extracting',
  AWAITING_CONFIRMATION: 'Awaiting Confirmation',
  FC_REVIEW: 'FC Review',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
};

export const EVENT_LABELS: Record<string, string> = {
  invoice_attached: 'Invoice uploaded',
  extraction_completed: 'Fields extracted',
  field_changed: 'Fields edited by requester',
  confirmed: 'Requester confirmed the request',
  approved: 'Request approved',
  rejected: 'Request rejected',
  returned: 'Returned to requester for correction',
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
