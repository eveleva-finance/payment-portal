import type { RequestStatus } from '@prisma/client';

export const STATUS_LABELS: Record<RequestStatus, string> = {
  EXTRACTING: 'Распознавание',
  AWAITING_CONFIRMATION: 'Ожидает подтверждения',
  FC_REVIEW: 'Проверка контролёра',
  APPROVED: 'Одобрено',
  REJECTED: 'Отклонено',
};

export const EVENT_LABELS: Record<string, string> = {
  invoice_attached: 'Счёт загружен',
  extraction_completed: 'Поля распознаны',
  field_changed: 'Поля изменены заявителем',
  confirmed: 'Заявитель подтвердил заявку',
  approved: 'Заявка одобрена',
  rejected: 'Заявка отклонена',
  returned: 'Возвращена заявителю на доработку',
};

export function eventLabel(eventType: string): string {
  return EVENT_LABELS[eventType] ?? eventType;
}

export function formatMoney(amount: string | number | null | undefined, currency: string | null | undefined): string {
  if (amount === null || amount === undefined) return '—';
  const n = typeof amount === 'string' ? Number.parseFloat(amount) : amount;
  if (Number.isNaN(n)) return '—';
  const formatted = n.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return currency ? `${formatted} ${currency}` : formatted;
}

export function formatDate(value: Date | string | null | undefined): string {
  if (!value) return '—';
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('ru-RU');
}

export function formatDateTime(value: Date | string | null | undefined): string {
  if (!value) return '—';
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('ru-RU');
}

export function confidenceClass(value: number | undefined | null): string {
  if (value === undefined || value === null || value === 0) return 'conf-none';
  if (value >= 0.75) return 'conf-high';
  if (value >= 0.5) return 'conf-mid';
  return 'conf-low';
}

export function confidenceLabel(value: number | undefined | null): string {
  if (value === undefined || value === null || value === 0) return 'не распознано';
  if (value >= 0.75) return 'уверенно';
  if (value >= 0.5) return 'возможно';
  return 'слабо';
}
