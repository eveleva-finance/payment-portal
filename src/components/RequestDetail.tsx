'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type {
  RequestStatus,
  PaymentStatus,
  BeneficiaryStatus,
  ValidationStatus,
  CfoMode,
  MandateState,
} from '@prisma/client';
import {
  STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  BENEFICIARY_STATUS_LABELS,
  VALIDATION_STATUS_LABELS,
  eventLabel,
  formatMoney,
  formatDate,
  formatDateTime,
  formatDay,
  confidenceClass,
  confidenceLabel,
} from '@/lib/labels';
import { isBeneficiaryVerified, needsSecondVerifier } from '@/lib/roles';
import { requiresPurposeCode, PURPOSE_CODES_BY_CURRENCY } from '@/lib/purposeCodes';
import { findNoInvoiceReason } from '@/lib/noInvoiceReasons';
import CurrencyInput from './CurrencyInput';
import AmountInput from './AmountInput';
import PdfPreview from './PdfPreview';
import PaymentDatePicker, { defaultPayOn } from './PaymentDatePicker';
import { formatPayDay, isWorkingDay } from '@/lib/paymentDays';
import { validateConfirmFields, type ConfirmField, type ConfirmFieldErrors } from '@/lib/confirmValidation';
import PayerEntityField, { type PayerEntityOption } from './PayerEntityField';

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
  payerEntity: PayerEntityOption | null;
  number: number;
  status: RequestStatus;
  paymentStatus: PaymentStatus | null;
  paidOn: string | null; // YYYY-MM-DD
  paidBy: string | null;
  approvedAt: string | null;
  payOn: string | null; // YYYY-MM-DD, set on approval
  payUrgent: boolean;
  payScheduledBy: string | null;
  fcApproveGoesToCfo: boolean;
  fileName: string | null;
  fileBytes: number | null;
  fileSha256: string | null;
  noInvoice: boolean;
  noInvoiceReasonCode: string | null;
  noInvoiceNote: string | null;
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
  purposeCode: string | null;
  costCentreId: string | null;
  costCentre: { id: string; name: string; ownerName: string } | null;
  cfoMode: CfoMode | null;
  cfoTriggerReasons: string[] | null;
  mandateState: MandateState | null;
  mandateVariancePct: string | null;
  mandate: { id: string; name: string } | null;
  extractionConfidence: Record<string, number> | null;
  requesterName: string;
  fcName: string;
  rejectReason: string | null;
  beneficiaryStatus: BeneficiaryStatus | null;
  beneficiary: {
    id: string;
    vendorName: string;
    verified: boolean;
    verifiedBy: string | null;
    verifiedAt: string | null;
    secondVerifiedBy: string | null;
    secondVerifiedAt: string | null;
  } | null;
  paymentInstruction: {
    rail: string;
    paymentMeansRail: string | null;
    paymentMeansLabel: string | null;
    purposeCode: string | null;
    validationStatus: ValidationStatus;
    validationErrors: string[] | null;
  } | null;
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
  { key: 'vendorName', label: 'Vendor', type: 'text', wide: true },
  { key: 'vendorTaxId', label: 'Vendor tax ID', type: 'text' },
  { key: 'invoiceNumber', label: 'Invoice number', type: 'text' },
  { key: 'invoiceDate', label: 'Invoice date', type: 'date' },
  { key: 'dueDate', label: 'Due date', type: 'date' },
  { key: 'amount', label: 'Amount', type: 'number' },
  { key: 'currency', label: 'Currency (ISO, e.g. USD)', type: 'text' },
  { key: 'vendorIban', label: 'IBAN', type: 'text' },
  { key: 'vendorAccountNumber', label: 'Account number', type: 'text' },
  { key: 'vendorSwift', label: 'SWIFT / BIC', type: 'text' },
  { key: 'vendorBankCode', label: 'Local bank code (ABA / MFO / sort code)', type: 'text' },
  { key: 'vendorBankName', label: 'Beneficiary bank', type: 'text' },
  { key: 'vendorBankAddress', label: 'Bank address', type: 'text', wide: true },
  { key: 'description', label: 'Describe Business Need', type: 'textarea', wide: true },
];

// Required at confirmation — mirrors the checks in confirm/route.ts.
// Invoice number/date only when there is an invoice; IBAN and account
// number are "one of the two".
function requiredNote(key: FieldKey, noInvoice: boolean): string | null {
  if (key === 'vendorIban' || key === 'vendorAccountNumber') return 'IBAN or account number';
  if (key === 'invoiceNumber' || key === 'invoiceDate') return noInvoice ? null : '';
  if (key === 'vendorName' || key === 'amount' || key === 'currency' || key === 'description') return '';
  return null;
}

function fieldId(key: ConfirmField): string {
  return key === 'costCentreId' ? 'costCentre' : key;
}

function fieldRowClass(error: string | undefined): string {
  return error ? 'field-row has-error' : 'field-row';
}

function FieldError({ message }: { message: string | undefined }) {
  return message ? (
    <div className="field-error" role="alert">
      {message}
    </div>
  ) : null;
}

function RequiredMark() {
  return (
    <span className="req" aria-hidden="true">
      *
    </span>
  );
}

export interface SerializedCostCentre {
  id: string;
  name: string;
  ownerName: string;
  ownerMapped: boolean; // an active Budget Owner account stands behind ownerName
}

// What the signed-in user may do on this request — decided on the server
// (src/lib/permissions.ts); the Route Handlers check the same rules again.
export interface ViewerRights {
  name: string;
  canConfirm: boolean;
  canOwnerReview: boolean;
  ownerReviewAsDelegate: boolean;
  canFcReview: boolean;
  canVerify: boolean;
  canCfoDecide: boolean;
  canMarkPaid: boolean;
  canChangePayerEntity: boolean;
}

function costCentreLabel(cc: SerializedCostCentre): string {
  return `${cc.name} (${cc.ownerName})${cc.ownerMapped ? '' : ' — no owner account, goes to the CFO'}`;
}

function WaitingFor({ children }: { children: React.ReactNode }) {
  return <div className="notice notice-warn">{children}</div>;
}

export default function RequestDetail({
  request,
  costCentres,
  vendorTwoVerifierThresholdUsd,
  viewer,
  payerEntities,
}: {
  request: SerializedRequest;
  costCentres: SerializedCostCentre[];
  vendorTwoVerifierThresholdUsd: number;
  viewer: ViewerRights;
  payerEntities: PayerEntityOption[]; // the active ones
}) {
  return (
    <>
      <h1>
        Request <span className="mono">#{request.number}</span>{' '}
        <span className={`status-pill status-${request.status}`}>{STATUS_LABELS[request.status]}</span>
        {request.paymentStatus && (
          <>
            {' '}
            <span className={`status-pill payment-${request.paymentStatus}`}>
              {PAYMENT_STATUS_LABELS[request.paymentStatus]}
            </span>
            {request.paymentStatus === 'TO_BE_PAID' && request.payUrgent && (
              <>
                {' '}
                <span className="status-pill payment-URGENT">Urgent</span>
              </>
            )}
          </>
        )}
      </h1>
      <p className="lead">
        Requester: {request.requesterName} · created {formatDateTime(request.createdAt)} · updated{' '}
        {formatDateTime(request.updatedAt)}
      </p>

      <div className="grid-2">
        {request.noInvoice ? (
          <section className="panel">
            <h2>No invoice</h2>
            <div className="notice notice-warn">
              <strong>Reason:</strong> {findNoInvoiceReason(request.noInvoiceReasonCode)?.label ?? request.noInvoiceReasonCode}
              {request.noInvoiceNote && <p>{request.noInvoiceNote}</p>}
            </div>
            <p className="hint">
              No document was ever attached to this request — every field was entered by hand, and this route
              always ends at a CFO approval regardless of amount or category.
            </p>
          </section>
        ) : (
          <section className="panel">
            <h2>Invoice (PDF)</h2>
            <PdfPreview src={`/api/files/${request.id}`} />
            <p className="hint">
              {request.fileName} · {((request.fileBytes ?? 0) / 1024).toFixed(0)} KB · SHA-256:{' '}
              <span className="mono">{request.fileSha256?.slice(0, 16)}…</span> ·{' '}
              <a href={`/api/files/${request.id}`} target="_blank" rel="noopener noreferrer">
                Open in a new tab
              </a>
            </p>
          </section>
        )}

        <div>
          {/* First in the column: for the Payment Officer it's the action on this page. */}
          {request.paymentStatus && <PaymentPanel request={request} viewer={viewer} />}

          {request.status === 'EXTRACTING' && (
            <section className="panel">
              <h2>Extracting</h2>
              <p className="muted">The system is reading the PDF&apos;s text layer and filling in the fields…</p>
            </section>
          )}

          {request.status === 'AWAITING_CONFIRMATION' &&
            (viewer.canConfirm ? (
              <ConfirmPanel request={request} costCentres={costCentres} />
            ) : (
              <section className="panel">
                <h2>Awaiting confirmation</h2>
                <WaitingFor>Waiting for {request.requesterName}, who raised this request, to review and confirm it.</WaitingFor>
              </section>
            ))}

          {request.status !== 'EXTRACTING' && request.status !== 'AWAITING_CONFIRMATION' && (
            <ReadOnlyFields request={request} viewer={viewer} payerEntities={payerEntities} />
          )}

          {request.status === 'OWNER_APPROVAL' && <OwnerReviewPanel request={request} viewer={viewer} />}

          {request.status === 'FC_REVIEW' && (
            <ReviewPanel
              request={request}
              vendorTwoVerifierThresholdUsd={vendorTwoVerifierThresholdUsd}
              costCentres={costCentres}
              viewer={viewer}
            />
          )}

          {request.status === 'CFO_DECISION' && <CfoDecisionPanel request={request} viewer={viewer} />}

          {request.status === 'APPROVED' && (
            <section className="panel">
              <h2>Outcome</h2>
              <p>
                The request is approved. Exporting the payment instruction to the bank belongs to a later phase of
                the design doc — this demo stops at building and validating it.
              </p>
              {request.beneficiaryStatus && (
                <BeneficiaryBanner
                  status={request.beneficiaryStatus}
                  beneficiary={request.beneficiary}
                  amount={request.amount}
                  thresholdUsd={vendorTwoVerifierThresholdUsd}
                />
              )}
              {request.paymentInstruction && <PaymentInstructionSummary instruction={request.paymentInstruction} />}
            </section>
          )}


          {request.status === 'REJECTED' && (
            <section className="panel">
              <h2>Rejection reason</h2>
              <p>{request.rejectReason ?? '—'}</p>
            </section>
          )}
        </div>
      </div>

      <section className="panel">
        <h2>Audit Journal</h2>
        <Journal events={request.events} />
      </section>
    </>
  );
}

function ConfirmPanel({
  request,
  costCentres,
}: {
  request: SerializedRequest;
  costCentres: SerializedCostCentre[];
}) {
  const router = useRouter();
  const [values, setValues] = useState<Record<FieldKey, string>>(
    Object.fromEntries(FIELD_META.map((f) => [f.key, request[f.key] ?? ''])) as Record<FieldKey, string>
  );
  const [purposeCode, setPurposeCode] = useState(request.purposeCode ?? '');
  const [costCentreId, setCostCentreId] = useState(request.costCentreId ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<ConfirmFieldErrors>({});

  // Typing in a field clears its message (and its IBAN/account partner's).
  function clearError(key: ConfirmField) {
    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next[key];
      if (key === 'vendorIban' || key === 'vendorAccountNumber') {
        delete next.vendorIban;
        delete next.vendorAccountNumber;
      }
      return next;
    });
  }

  function set(key: FieldKey, value: string) {
    setValues((prev) => ({ ...prev, [key]: value }));
    clearError(key as ConfirmField);
  }

  const purposeCodeOptions = PURPOSE_CODES_BY_CURRENCY[values.currency.toUpperCase()];

  // Show every message under its field and bring the first one into view.
  function showFieldErrors(errors: ConfirmFieldErrors) {
    setFieldErrors(errors);
    const order: ConfirmField[] = ['costCentreId', ...(FIELD_META.map((f) => f.key) as ConfirmField[]), 'purposeCode'];
    const first = order.find((key) => errors[key]);
    if (!first) return;
    const el = document.getElementById(fieldId(first));
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el?.focus({ preventScroll: true });
  }

  async function handleConfirm(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const body = { ...values, purposeCode, costCentreId };
    const errors = validateConfirmFields(body, request.noInvoice);
    if (Object.keys(errors).length) {
      showFieldErrors(errors);
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/requests/${request.id}/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok && data.fieldErrors) {
        showFieldErrors(data.fieldErrors);
        return;
      }
      if (!res.ok) throw new Error(data.error || 'Failed to confirm the request');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel">
      <h2>Review the extracted data</h2>
      <p className="hint">
        {request.noInvoice
          ? 'No invoice to read — fill in every field by hand, then confirm.'
          : "The system pre-filled these fields from the PDF text. Fix anything misread, then confirm."}{' '}
        Fields marked <RequiredMark /> are required.
      </p>
      <p className="hint">
        Payer entity:{' '}
        <strong>
          <PayerEntityField requestId={request.id} current={request.payerEntity} options={[]} canChange={false} />
        </strong>
        {request.payerEntity ? ' — read from the invoice; the FC can change it.' : '.'}
      </p>
      <form onSubmit={handleConfirm}>
        {error && <div className="error-banner">{error}</div>}
        <div className={fieldRowClass(fieldErrors.costCentreId)}>
          <label htmlFor="costCentre">
            Cost centre — its budget owner approves first
            <RequiredMark />
          </label>
          <select
            id="costCentre"
            value={costCentreId}
            aria-invalid={!!fieldErrors.costCentreId}
            onChange={(e) => {
              setCostCentreId(e.target.value);
              clearError('costCentreId');
            }}
          >
            <option value="">— select —</option>
            {costCentres.map((cc) => (
              <option key={cc.id} value={cc.id}>
                {costCentreLabel(cc)}
              </option>
            ))}
          </select>
          <FieldError message={fieldErrors.costCentreId} />
        </div>
        {FIELD_META.map((f) => {
          const conf = request.extractionConfidence?.[f.key];
          const required = requiredNote(f.key, request.noInvoice);
          const fieldError = fieldErrors[f.key as ConfirmField];
          return (
            <div className={fieldRowClass(fieldError)} key={f.key}>
              <label htmlFor={f.key}>
                {f.label}
                {required !== null && <RequiredMark />}
                {required && <span className="conf conf-none">({required})</span>}
                <span className={`conf ${confidenceClass(conf)}`}> · {confidenceLabel(conf)}</span>
              </label>
              {f.type === 'textarea' ? (
                <textarea id={f.key} value={values[f.key]} onChange={(e) => set(f.key, e.target.value)} />
              ) : f.key === 'currency' ? (
                <CurrencyInput id={f.key} value={values[f.key]} onChange={(v) => set(f.key, v)} />
              ) : f.key === 'amount' ? (
                <AmountInput id={f.key} value={values[f.key]} onChange={(v) => set(f.key, v)} />
              ) : (
                <input
                  id={f.key}
                  type={f.type === 'number' ? 'text' : f.type}
                  inputMode={f.type === 'number' ? 'decimal' : undefined}
                  value={values[f.key]}
                  onChange={(e) => set(f.key, e.target.value)}
                />
              )}
              <FieldError message={fieldError} />
            </div>
          );
        })}
        {purposeCodeOptions && (
          <div className={fieldRowClass(fieldErrors.purposeCode)}>
            <label htmlFor="purposeCode">
              Purpose-of-payment code (required for {values.currency})
              <RequiredMark />
            </label>
            <select
              id="purposeCode"
              value={purposeCode}
              onChange={(e) => {
                setPurposeCode(e.target.value);
                clearError('purposeCode');
              }}
            >
              <option value="">— select —</option>
              {purposeCodeOptions.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.label}
                </option>
              ))}
            </select>
            <FieldError message={fieldErrors.purposeCode} />
          </div>
        )}
        <div className="actions">
          <button type="submit" className="primary" disabled={busy}>
            {busy ? 'Confirming…' : 'Confirm and send for review'}
          </button>
        </div>
      </form>
    </section>
  );
}

function ReadOnlyFields({
  request,
  viewer,
  payerEntities,
}: {
  request: SerializedRequest;
  viewer: ViewerRights;
  payerEntities: PayerEntityOption[];
}) {
  return (
    <section className="panel">
      <h2>Request data</h2>
      <table>
        <tbody>
          {FIELD_META.map((f) => {
            const monoFields: FieldKey[] = [
              'amount',
              'invoiceNumber',
              'vendorIban',
              'vendorAccountNumber',
              'vendorSwift',
              'vendorBankCode',
            ];
            return (
              <tr key={f.key}>
                <th>{f.label}</th>
                <td className={monoFields.includes(f.key) ? 'mono' : undefined}>
                  {f.key === 'amount'
                    ? formatMoney(request.amount, request.currency)
                    : f.key === 'currency'
                      ? (request.currency ?? '—')
                      : f.key === 'invoiceDate' || f.key === 'dueDate'
                        ? formatDate(request[f.key])
                        : (request[f.key] ?? '—')}
                </td>
              </tr>
            );
          })}
          {requiresPurposeCode(request.currency) && (
            <tr>
              <th>Purpose-of-payment code</th>
              <td className="mono">{request.purposeCode ?? '—'}</td>
            </tr>
          )}
          <tr>
            <th>Cost centre</th>
            <td>{request.costCentre ? `${request.costCentre.name} (${request.costCentre.ownerName})` : '—'}</td>
          </tr>
          <tr>
            <th>Payer entity</th>
            <td>
              <PayerEntityField
                requestId={request.id}
                current={request.payerEntity}
                options={payerEntities}
                canChange={viewer.canChangePayerEntity}
              />
            </td>
          </tr>
          {request.mandateState && request.mandateState !== 'NONE' && (
            <tr>
              <th>Mandate</th>
              <td>
                {request.mandate?.name ?? '—'} —{' '}
                {request.mandateState === 'MATCHED' ? (
                  <span style={{ color: 'var(--green)' }}>matched</span>
                ) : (
                  <span style={{ color: 'var(--amber)' }}>deviated</span>
                )}
                {request.mandateVariancePct !== null && ` (variance ${Number(request.mandateVariancePct) >= 0 ? '+' : ''}${request.mandateVariancePct}%)`}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </section>
  );
}

function ReviewPanel({
  request,
  vendorTwoVerifierThresholdUsd,
  costCentres,
  viewer,
}: {
  request: SerializedRequest;
  vendorTwoVerifierThresholdUsd: number;
  costCentres: SerializedCostCentre[];
  viewer: ViewerRights;
}) {
  const router = useRouter();
  const [comment, setComment] = useState('');
  const [recodeCostCentreId, setRecodeCostCentreId] = useState('');
  const [payOn, setPayOn] = useState(defaultPayOn);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isNewOrChanged = request.beneficiaryStatus === 'NEW' || request.beneficiaryStatus === 'MISMATCH';
  const needsFirstVerification = isNewOrChanged && !request.beneficiary?.verified;
  const needsSecondVerification =
    isNewOrChanged &&
    !!request.beneficiary?.verified &&
    needsSecondVerifier(request.amount, vendorTwoVerifierThresholdUsd) &&
    !request.beneficiary?.secondVerifiedBy;
  const needsVerification = needsFirstVerification || needsSecondVerification;

  // §5: "a mandate draw's coding comes from the mandate, so re-coding one
  // is barred at the desk" — the matched-mandate case only; a deviated one
  // still takes the ordinary chain and can be re-coded like any other.
  const recodeBarred = request.mandateState === 'MATCHED';

  async function act(action: 'approve' | 'reject' | 'return' | 'recode') {
    setError(null);
    if ((action === 'reject' || action === 'return' || action === 'recode') && !comment.trim()) {
      setError('Enter a reason in the comment field');
      return;
    }
    if (action === 'recode' && !recodeCostCentreId) {
      setError('Select the cost centre to re-code this request to');
      return;
    }
    if (action === 'approve' && !request.fcApproveGoesToCfo && (!payOn || !isWorkingDay(payOn))) {
      setError('Choose a working day for the payment');
      return;
    }
    setBusy(action);
    try {
      const res = await fetch(`/api/requests/${request.id}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, comment, costCentreId: recodeCostCentreId || undefined, payOn }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Action failed');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="panel">
      <h2>Financial Controller review</h2>
      {error && <div className="error-banner">{error}</div>}
      {request.beneficiaryStatus && (
        <BeneficiaryBanner
          status={request.beneficiaryStatus}
          beneficiary={request.beneficiary}
          amount={request.amount}
          thresholdUsd={vendorTwoVerifierThresholdUsd}
        />
      )}
      {needsVerification && (
        <VerificationStep
          request={request}
          viewer={viewer}
          step={needsFirstVerification ? 'first' : 'second'}
        />
      )}
      {!viewer.canFcReview ? (
        <WaitingFor>
          Waiting for a Financial Controller to review
          {needsVerification ? ', once a Vendor Administrator has verified the bank details' : ''}.
        </WaitingFor>
      ) : (
        <>
          <div className="field-row">
            <label htmlFor="comment">Comment (required for reject, return or re-code)</label>
            <textarea id="comment" value={comment} onChange={(e) => setComment(e.target.value)} />
          </div>
          {request.fcApproveGoesToCfo ? (
            <p className="hint">Approving passes it on to the CFO, who sets the payment date.</p>
          ) : (
            <PaymentDatePicker id="fc-pay-on" value={payOn} onChange={setPayOn} />
          )}
          <div className="actions">
            <button
              className="success"
              disabled={busy !== null || needsVerification}
              title={needsVerification ? 'Verify the beneficiary above before approving' : undefined}
              onClick={() => act('approve')}
            >
              {busy === 'approve' ? 'Approving…' : 'Approve'}
            </button>
            <button className="warning" disabled={busy !== null} onClick={() => act('return')}>
              {busy === 'return' ? 'Returning…' : 'Return for correction'}
            </button>
            <button className="danger-solid" disabled={busy !== null} onClick={() => act('reject')}>
              {busy === 'reject' ? 'Rejecting…' : 'Reject'}
            </button>
          </div>

          <h2 style={{ marginTop: 20 }}>Re-code</h2>
          {recodeBarred ? (
            <p className="hint">
              This is a matched mandate draw — its coding comes from the mandate, not the FC. Supersede the mandate
              instead of re-coding this request.
            </p>
          ) : (
            <>
              <p className="hint">Sends it back to the budget owner of a different cost centre, with a reason.</p>
              <div className="field-row">
                <label htmlFor="recode-cc">Re-code to cost centre</label>
                <select id="recode-cc" value={recodeCostCentreId} onChange={(e) => setRecodeCostCentreId(e.target.value)}>
                  <option value="">— select —</option>
                  {costCentres
                    .filter((cc) => cc.id !== request.costCentreId && cc.ownerMapped)
                    .map((cc) => (
                      <option key={cc.id} value={cc.id}>
                        {cc.name} ({cc.ownerName})
                      </option>
                    ))}
                </select>
              </div>
              <div className="actions">
                <button className="secondary" disabled={busy !== null} onClick={() => act('recode')}>
                  {busy === 'recode' ? 'Re-coding…' : 'Re-code'}
                </button>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}

function OwnerReviewPanel({ request, viewer }: { request: SerializedRequest; viewer: ViewerRights }) {
  const router = useRouter();
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function act(action: 'approve' | 'reject' | 'return') {
    setError(null);
    if ((action === 'reject' || action === 'return') && !comment.trim()) {
      setError('Enter a reason in the comment field');
      return;
    }
    setBusy(action);
    try {
      const res = await fetch(`/api/requests/${request.id}/owner-review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, comment }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Action failed');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setBusy(null);
    }
  }

  const owner = request.costCentre
    ? `${request.costCentre.ownerName}, the budget owner of ${request.costCentre.name}`
    : 'the budget owner';

  if (!viewer.canOwnerReview) {
    return (
      <section className="panel">
        <h2>Budget owner approval</h2>
        <WaitingFor>Waiting for {owner} (or their active delegate) to approve.</WaitingFor>
      </section>
    );
  }

  return (
    <section className="panel">
      <h2>Budget owner approval</h2>
      {error && <div className="error-banner">{error}</div>}
      <p className="hint">
        {viewer.ownerReviewAsDelegate
          ? `You are acting as the active delegate of ${owner}.`
          : `You are ${owner}.`}
      </p>
      <div className="field-row">
        <label htmlFor="owner-comment">Comment (required for reject or return)</label>
        <textarea id="owner-comment" value={comment} onChange={(e) => setComment(e.target.value)} />
      </div>
      <div className="actions">
        <button className="success" disabled={busy !== null} onClick={() => act('approve')}>
          {busy === 'approve' ? 'Approving…' : 'Approve'}
        </button>
        <button className="warning" disabled={busy !== null} onClick={() => act('return')}>
          {busy === 'return' ? 'Returning…' : 'Return for correction'}
        </button>
        <button className="danger-solid" disabled={busy !== null} onClick={() => act('reject')}>
          {busy === 'reject' ? 'Rejecting…' : 'Reject'}
        </button>
      </div>
    </section>
  );
}

function CfoDecisionPanel({ request, viewer }: { request: SerializedRequest; viewer: ViewerRights }) {
  const router = useRouter();
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isRelease = request.cfoMode === 'RELEASE';
  const [payOn, setPayOn] = useState(defaultPayOn);
  const [urgent, setUrgent] = useState(false);

  async function act(action: 'release' | 'approve' | 'reject' | 'return') {
    setError(null);
    if ((action === 'reject' || action === 'return') && !comment.trim()) {
      setError('Enter a reason in the comment field');
      return;
    }
    if ((action === 'release' || action === 'approve') && (!payOn || !isWorkingDay(payOn))) {
      setError('Choose a working day for the payment');
      return;
    }
    setBusy(action);
    try {
      const res = await fetch(`/api/requests/${request.id}/cfo-decision`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, comment, payOn, urgent }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Action failed');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="panel">
      <h2>CFO decision — {isRelease ? 'Release' : 'Approval'}</h2>
      {error && <div className="error-banner">{error}</div>}
      <p className="hint">
        {isRelease
          ? 'The amount is already approved — this is only about payment timing.'
          : 'Why this reached the CFO:'}
      </p>
      {!!request.cfoTriggerReasons?.length && (
        <ul>
          {request.cfoTriggerReasons.map((reason, i) => (
            <li key={i}>{reason}</li>
          ))}
        </ul>
      )}
      {!viewer.canCfoDecide ? (
        <WaitingFor>Waiting for the CFO (or an activated Deputy CFO) to decide.</WaitingFor>
      ) : (
        <>
          <div className="field-row">
            <label htmlFor="cfo-comment">Comment (required for reject or return)</label>
            <textarea id="cfo-comment" value={comment} onChange={(e) => setComment(e.target.value)} />
          </div>
          <PaymentDatePicker id="cfo-pay-on" value={payOn} onChange={setPayOn} urgent={urgent} onUrgent={setUrgent} />
          <div className="actions">
            {isRelease ? (
              <button className="success" disabled={busy !== null} onClick={() => act('release')}>
                {busy === 'release' ? 'Releasing…' : 'Release'}
              </button>
            ) : (
              <button className="success" disabled={busy !== null} onClick={() => act('approve')}>
                {busy === 'approve' ? 'Approving…' : 'Approve'}
              </button>
            )}
            <button className="warning" disabled={busy !== null} onClick={() => act('return')}>
              {busy === 'return' ? 'Returning…' : 'Return for correction'}
            </button>
            <button className="danger-solid" disabled={busy !== null} onClick={() => act('reject')}>
              {busy === 'reject' ? 'Rejecting…' : 'Reject'}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

// The payment step after approval: a Payment Officer enters the date the
// payment was made and marks it paid (final); everyone else sees where it is.
function PaymentPanel({ request, viewer }: { request: SerializedRequest; viewer: ViewerRights }) {
  const router = useRouter();
  // Dates in the viewer's own calendar: today, and the day it was approved.
  const localDay = (d: Date) => d.toLocaleDateString('en-CA');
  const today = localDay(new Date());
  const earliest = request.approvedAt ? localDay(new Date(request.approvedAt)) : undefined;
  // Defaults to the scheduled day once it has come; until then, today.
  const [paidOn, setPaidOn] = useState(request.payOn && request.payOn <= today ? request.payOn : today);
  const scheduled = request.payOn && (
    <p className="pay-schedule">
      Scheduled for <strong>{formatPayDay(request.payOn)}</strong>
      {request.payUrgent && <span className="status-pill payment-URGENT ml-sm">Urgent</span>}
      {request.payScheduledBy && <span className="muted"> · by {request.payScheduledBy}</span>}
    </p>
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function markPaid(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!paidOn) return setError('Enter the date the payment was made');
    if (!window.confirm(`Mark request #${request.number} as paid on ${formatDay(paidOn)}? This can’t be undone.`)) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/requests/${request.id}/mark-paid`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paidOn }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to mark as paid');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel">
      <h2>Payment</h2>
      {request.paymentStatus === 'PAID' ? (
        <div className="notice notice-good">
          <strong>Paid</strong> on {formatDay(request.paidOn)}
          {request.paidBy && <> by {request.paidBy}</>}.
        </div>
      ) : viewer.canMarkPaid ? (
        <form onSubmit={markPaid}>
          {error && <div className="error-banner">{error}</div>}
          {scheduled}
          <div className="field-row">
            <label htmlFor="paid-on">Payment date</label>
            <input
              id="paid-on"
              type="date"
              value={paidOn}
              min={earliest}
              max={today}
              onChange={(e) => setPaidOn(e.target.value)}
            />
          </div>
          <p className="hint">Marking it paid is final — it can’t be undone.</p>
          <div className="actions">
            <button type="submit" className="success" disabled={busy}>
              {busy ? 'Saving…' : 'Mark as paid'}
            </button>
          </div>
        </form>
      ) : (
        <>
          {scheduled}
          <WaitingFor>To be paid — waiting for a Payment Officer to make the payment and mark it as paid.</WaitingFor>
        </>
      )}
    </section>
  );
}

function BeneficiaryBanner({
  status,
  beneficiary,
  amount,
  thresholdUsd,
}: {
  status: BeneficiaryStatus;
  beneficiary: SerializedRequest['beneficiary'];
  amount?: string | null;
  thresholdUsd: number;
}) {
  // Each verification step in its own colour: a done check is green; red
  // for changed details nobody has checked yet, amber for a new vendor not
  // yet checked and for a second check still owed (a separate box), so the
  // first check reads green as soon as it's done.
  const verified = isBeneficiaryVerified({ beneficiaryStatus: status, amount, beneficiary }, thresholdUsd);
  const firstDone = !!beneficiary?.verified;
  const secondPending = firstDone && !verified;
  const noticeClass =
    status === 'MATCHED' || firstDone ? 'notice-good' : status === 'MISMATCH' ? 'notice-bad' : 'notice-warn';
  const headline =
    status === 'MATCHED'
      ? BENEFICIARY_STATUS_LABELS.MATCHED
      : verified
        ? 'Bank details verified'
        : secondPending
          ? 'First verification done'
          : BENEFICIARY_STATUS_LABELS[status];
  return (
    <>
      <div className={`notice ${noticeClass}`}>
        <strong>Beneficiary:</strong> {headline}
        {status === 'MISMATCH' && firstDone && <p>Bank details changed since last payment.</p>}
        {firstDone && (
          <p>
            Verified by {beneficiary.verifiedBy} on {formatDateTime(beneficiary.verifiedAt)}.
          </p>
        )}
        {beneficiary?.secondVerifiedBy && (
          <p>
            Second-verified by {beneficiary.secondVerifiedBy} on {formatDateTime(beneficiary.secondVerifiedAt)}.
          </p>
        )}
      </div>
      {secondPending && (
        <div className="notice notice-warn">
          <strong>Second verification:</strong> waiting for another Vendor Administrator
          <p>
            This request is at or above ${thresholdUsd.toLocaleString('en-US')} — a second, independent Vendor
            Administrator must also verify before approval.
          </p>
        </div>
      )}
    </>
  );
}

// §6a/§6b: who may take the verification step in front of them, and why
// not when they can't — the Route Handler checks the same rules.
function VerificationStep({
  request,
  viewer,
  step,
}: {
  request: SerializedRequest;
  viewer: ViewerRights;
  step: 'first' | 'second';
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const didFirst = step === 'second' && request.beneficiary?.verifiedBy?.toLowerCase() === viewer.name.toLowerCase();
  const isRequester = request.requesterName.toLowerCase() === viewer.name.toLowerCase();

  async function verify() {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/requests/${request.id}/verify-beneficiary`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to verify the beneficiary');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setBusy(false);
    }
  }

  const waitingText =
    step === 'first'
      ? 'Waiting for a Vendor Administrator to verify the bank details.'
      : 'Waiting for a second, different Vendor Administrator to verify the bank details.';

  if (!viewer.canVerify || didFirst) {
    return (
      <WaitingFor>
        {waitingText}
        {viewer.canVerify && didFirst && <p>You did the first verification — it can&apos;t be you again.</p>}
        {!viewer.canVerify && isRequester && <p>You raised this request, so you can&apos;t verify it.</p>}
      </WaitingFor>
    );
  }

  return (
    <div className="field-row">
      {error && <div className="error-banner">{error}</div>}
      <div className="actions" style={{ marginTop: 0 }}>
        <button type="button" className="success" disabled={busy} onClick={verify}>
          {busy ? 'Verifying…' : step === 'first' ? 'Verify beneficiary' : 'Confirm second verification'}
        </button>
      </div>
      <p className="hint">
        As {viewer.name}, Vendor Administrator — you confirm these bank details belong to this vendor.
      </p>
    </div>
  );
}

function PaymentInstructionSummary({
  instruction,
}: {
  instruction: NonNullable<SerializedRequest['paymentInstruction']>;
}) {
  const noticeClass =
    instruction.validationStatus === 'VALID'
      ? 'notice-good'
      : instruction.validationStatus === 'INVALID'
        ? 'notice-bad'
        : 'notice-warn';
  return (
    <div className={`notice ${noticeClass}`}>
      <strong>Payment instruction:</strong> <span className="mono">{instruction.rail.toUpperCase()}</span> rail ·{' '}
      {VALIDATION_STATUS_LABELS[instruction.validationStatus]}
      {instruction.validationErrors && instruction.validationErrors.length > 0 && (
        <p>{instruction.validationErrors.join('; ')}</p>
      )}
      {instruction.paymentMeansLabel && (
        <p>
          Payment means: {instruction.paymentMeansLabel}
          {instruction.purposeCode && (
            <>
              {' '}
              · Purpose code: <span className="mono">{instruction.purposeCode}</span>
            </>
          )}
        </p>
      )}
    </div>
  );
}

function Journal({ events }: { events: SerializedEvent[] }) {
  if (events.length === 0) return <p className="muted">No events yet.</p>;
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
