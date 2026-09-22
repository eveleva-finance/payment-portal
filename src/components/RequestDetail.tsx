'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { RequestStatus } from '@prisma/client';
import {
  STATUS_LABELS,
  eventLabel,
  formatMoney,
  formatDate,
  formatDateTime,
  confidenceClass,
  confidenceLabel,
} from '@/lib/labels';

export interface SerializedEvent {
  id: string;
  seq: number;
  eventType: string;
  fromStatus: RequestStatus | null;
  toStatus: RequestStatus | null;
  actor: string;
  comment: string | null;
  changedFields: Record<string, unknown> | null;
  occurredAt: string;
}

export interface SerializedRequest {
  id: string;
  number: number;
  status: RequestStatus;
  fileName: string;
  fileBytes: number;
  fileSha256: string;
  vendorName: string | null;
  vendorTaxId: string | null;
  vendorIban: string | null;
  vendorAccountNumber: string | null;
  vendorSwift: string | null;
  vendorBankCode: string | null;
  vendorBankName: string | null;
  vendorBankAddress: string | null;
  invoiceNumber: string | null;
  invoiceDate: string | null;
  dueDate: string | null;
  amount: string | null;
  currency: string | null;
  description: string | null;
  extractionConfidence: Record<string, number> | null;
  requesterName: string;
  fcName: string;
  rejectReason: string | null;
  createdAt: string;
  updatedAt: string;
  events: SerializedEvent[];
}

type FieldKey = keyof Pick<
  SerializedRequest,
  | 'vendorName'
  | 'vendorTaxId'
  | 'invoiceNumber'
  | 'invoiceDate'
  | 'dueDate'
  | 'amount'
  | 'currency'
  | 'vendorIban'
  | 'vendorAccountNumber'
  | 'vendorSwift'
  | 'vendorBankCode'
  | 'vendorBankName'
  | 'vendorBankAddress'
  | 'description'
>;

const FIELD_META: Array<{ key: FieldKey; label: string; type: 'text' | 'date' | 'number' | 'textarea'; wide?: boolean }> = [
  { key: 'vendorName', label: 'Поставщик', type: 'text', wide: true },
  { key: 'vendorTaxId', label: 'Налоговый номер поставщика', type: 'text' },
  { key: 'invoiceNumber', label: 'Номер счёта', type: 'text' },
  { key: 'invoiceDate', label: 'Дата счёта', type: 'date' },
  { key: 'dueDate', label: 'Срок оплаты', type: 'date' },
  { key: 'amount', label: 'Сумма', type: 'number' },
  { key: 'currency', label: 'Валюта (ISO, напр. USD)', type: 'text' },
  { key: 'vendorIban', label: 'IBAN', type: 'text' },
  { key: 'vendorAccountNumber', label: 'Номер счёта / Account No.', type: 'text' },
  { key: 'vendorSwift', label: 'SWIFT / BIC', type: 'text' },
  { key: 'vendorBankCode', label: 'Локальный код банка (ABA / МФО / sort code)', type: 'text' },
  { key: 'vendorBankName', label: 'Банк получателя', type: 'text' },
  { key: 'vendorBankAddress', label: 'Адрес банка', type: 'text', wide: true },
  { key: 'description', label: 'Назначение платежа', type: 'textarea', wide: true },
];

export default function RequestDetail({ request }: { request: SerializedRequest }) {
  return (
    <>
      <h1>
        Заявка №{request.number}{' '}
        <span className={`status-pill status-${request.status}`}>{STATUS_LABELS[request.status]}</span>
      </h1>
      <p className="lead">
        Заявитель: {request.requesterName} · создана {formatDateTime(request.createdAt)} · обновлена{' '}
        {formatDateTime(request.updatedAt)}
      </p>

      <div className="grid-2">
        <section className="panel">
          <h2>Счёт (PDF)</h2>
          <iframe className="pdf-frame" src={`/api/files/${request.id}`} title="Invoice PDF" />
          <p className="hint">
            {request.fileName} · {(request.fileBytes / 1024).toFixed(0)} КБ · SHA-256:{' '}
            <span className="mono">{request.fileSha256.slice(0, 16)}…</span>
          </p>
        </section>

        <div>
          {request.status === 'EXTRACTING' && (
            <section className="panel">
              <h2>Распознавание</h2>
              <p className="muted">Система читает текстовый слой PDF и заполняет поля…</p>
            </section>
          )}

          {request.status === 'AWAITING_CONFIRMATION' && <ConfirmPanel request={request} />}

          {request.status !== 'EXTRACTING' && request.status !== 'AWAITING_CONFIRMATION' && (
            <ReadOnlyFields request={request} />
          )}

          {request.status === 'FC_REVIEW' && <ReviewPanel request={request} />}

          {request.status === 'APPROVED' && (
            <section className="panel">
              <h2>Итог</h2>
              <p>
                Заявка одобрена. В рамках Фазы 1 демо заканчивается здесь — сборка платёжного поручения и выгрузка в
                банк относятся к следующим фазам ТЗ.
              </p>
            </section>
          )}

          {request.status === 'REJECTED' && (
            <section className="panel">
              <h2>Причина отказа</h2>
              <p>{request.rejectReason ?? '—'}</p>
            </section>
          )}
        </div>
      </div>

      <section className="panel">
        <h2>Журнал действий</h2>
        <Journal events={request.events} />
      </section>
    </>
  );
}

function ConfirmPanel({ request }: { request: SerializedRequest }) {
  const router = useRouter();
  const [values, setValues] = useState<Record<FieldKey, string>>(
    Object.fromEntries(FIELD_META.map((f) => [f.key, request[f.key] ?? ''])) as Record<FieldKey, string>
  );
  const [actor, setActor] = useState(request.requesterName);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function set(key: FieldKey, value: string) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  async function handleConfirm(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/requests/${request.id}/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...values, actor }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Не удалось подтвердить заявку');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Неизвестная ошибка');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel">
      <h2>Проверьте распознанные данные</h2>
      <p className="hint">Система предзаполнила поля из текста PDF. Исправьте всё, что распознано неверно, и подтвердите.</p>
      <form onSubmit={handleConfirm}>
        {error && <div className="error-banner">{error}</div>}
        <div className="field-row">
          <label htmlFor="actor">Заявитель</label>
          <input id="actor" type="text" value={actor} onChange={(e) => setActor(e.target.value)} />
        </div>
        {FIELD_META.map((f) => {
          const conf = request.extractionConfidence?.[f.key];
          return (
            <div className="field-row" key={f.key}>
              <label htmlFor={f.key}>
                {f.label}
                <span className={`conf ${confidenceClass(conf)}`}> · {confidenceLabel(conf)}</span>
              </label>
              {f.type === 'textarea' ? (
                <textarea id={f.key} value={values[f.key]} onChange={(e) => set(f.key, e.target.value)} />
              ) : (
                <input
                  id={f.key}
                  type={f.type === 'number' ? 'text' : f.type}
                  inputMode={f.type === 'number' ? 'decimal' : undefined}
                  value={values[f.key]}
                  onChange={(e) => set(f.key, e.target.value)}
                />
              )}
            </div>
          );
        })}
        <div className="actions">
          <button type="submit" className="primary" disabled={busy}>
            {busy ? 'Подтверждение…' : 'Подтвердить и отправить на проверку'}
          </button>
        </div>
      </form>
    </section>
  );
}

function ReadOnlyFields({ request }: { request: SerializedRequest }) {
  return (
    <section className="panel">
      <h2>Данные заявки</h2>
      <table>
        <tbody>
          {FIELD_META.map((f) => (
            <tr key={f.key}>
              <th>{f.label}</th>
              <td>
                {f.key === 'amount'
                  ? formatMoney(request.amount, request.currency)
                  : f.key === 'currency'
                    ? request.currency ?? '—'
                    : f.key === 'invoiceDate' || f.key === 'dueDate'
                      ? formatDate(request[f.key])
                      : (request[f.key] ?? '—')}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function ReviewPanel({ request }: { request: SerializedRequest }) {
  const router = useRouter();
  const [actor, setActor] = useState(request.fcName);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function act(action: 'approve' | 'reject' | 'return') {
    setError(null);
    if ((action === 'reject' || action === 'return') && !comment.trim()) {
      setError('Укажите причину в поле комментария');
      return;
    }
    setBusy(action);
    try {
      const res = await fetch(`/api/requests/${request.id}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, actor, comment }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Действие не выполнено');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Неизвестная ошибка');
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="panel">
      <h2>Проверка финансового контролёра</h2>
      {error && <div className="error-banner">{error}</div>}
      <div className="field-row">
        <label htmlFor="fc">Контролёр</label>
        <input id="fc" type="text" value={actor} onChange={(e) => setActor(e.target.value)} />
      </div>
      <div className="field-row">
        <label htmlFor="comment">Комментарий (обязателен для отклонения или возврата)</label>
        <textarea id="comment" value={comment} onChange={(e) => setComment(e.target.value)} />
      </div>
      <div className="actions">
        <button className="primary" disabled={busy !== null} onClick={() => act('approve')}>
          {busy === 'approve' ? 'Одобрение…' : 'Одобрить'}
        </button>
        <button className="secondary" disabled={busy !== null} onClick={() => act('return')}>
          {busy === 'return' ? 'Возврат…' : 'Вернуть на доработку'}
        </button>
        <button className="danger" disabled={busy !== null} onClick={() => act('reject')}>
          {busy === 'reject' ? 'Отклонение…' : 'Отклонить'}
        </button>
      </div>
    </section>
  );
}

function Journal({ events }: { events: SerializedEvent[] }) {
  if (events.length === 0) return <p className="muted">Событий пока нет.</p>;
  return (
    <ul className="journal">
      {events.map((e) => (
        <li key={e.id}>
          <strong>{eventLabel(e.eventType)}</strong>
          <div className="meta">
            {formatDateTime(e.occurredAt)} · {e.actor}
            {e.fromStatus && e.toStatus && (
              <>
                {' '}
                · {STATUS_LABELS[e.fromStatus]} → {STATUS_LABELS[e.toStatus]}
              </>
            )}
          </div>
          {e.comment && <div className="comment">{e.comment}</div>}
          {e.changedFields && Object.keys(e.changedFields).length > 0 && (
            <ChangedFields data={e.changedFields} />
          )}
        </li>
      ))}
    </ul>
  );
}

function ChangedFields({ data }: { data: Record<string, unknown> }) {
  if ('extracted' in data) return null; // raw extraction dump, not shown inline
  return (
    <div className="comment mono">
      {Object.entries(data)
        .map(([field, change]) => {
          if (change && typeof change === 'object' && 'from' in change && 'to' in change) {
            const c = change as { from: unknown; to: unknown };
            return `${field}: ${String(c.from ?? '—')} → ${String(c.to ?? '—')}`;
          }
          return `${field}: ${String(change)}`;
        })
        .join(' · ')}
    </div>
  );
}
