export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { transition, appendEvent, TransitionError } from '@/lib/statemachine';
import { matchBeneficiary } from '@/lib/beneficiary';
import { matchMandate } from '@/lib/mandateMatch';
import { requiresPurposeCode, isValidPurposeCode } from '@/lib/purposeCodes';
import { getConfigValue } from '@/lib/routingConfig';
import { getCurrentUser } from '@/lib/auth';
import { isRequesterOf, findCostCentreOwner } from '@/lib/permissions';

const EDITABLE_TEXT_FIELDS = [
  'vendorName',
  'vendorTaxId',
  'vendorIban',
  'vendorAccountNumber',
  'vendorSwift',
  'vendorBankCode',
  'vendorBankName',
  'vendorBankAddress',
  'invoiceNumber',
  'currency',
  'description',
  'purposeCode',
  'costCentreId',
] as const;

const EDITABLE_DATE_FIELDS = ['invoiceDate', 'dueDate'] as const;

function asNullableString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : null;
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: 'Malformed request body' }, { status: 400 });

  const current = await prisma.paymentRequest.findUnique({ where: { id } });
  if (!current) return NextResponse.json({ error: 'Request not found' }, { status: 404 });
  if (!isRequesterOf(user, current)) {
    return NextResponse.json({ error: `Only ${current.requesterName}, who raised this request, may confirm it` }, { status: 403 });
  }
  if (current.status !== 'AWAITING_CONFIRMATION') {
    return NextResponse.json(
      { error: `Request is in status "${current.status}" — confirmation is not available` },
      { status: 409 }
    );
  }

  const amountRaw = asNullableString(body.amount);
  if (!amountRaw || Number.isNaN(Number.parseFloat(amountRaw)) || Number.parseFloat(amountRaw) <= 0) {
    return NextResponse.json({ error: 'Amount must be a positive number' }, { status: 400 });
  }

  // §9a: "Above it the route is unavailable... a request whose amount is
  // raised past the cap after the reason was chosen is returned to the
  // requester." Enforced here, at confirmation, since this demo's
  // no-invoice draft opens with no amount at all to check earlier.
  if (current.noInvoice) {
    const noInvoiceMaxUsd = await getConfigValue<number>('no_invoice_max_usd');
    if (Number.parseFloat(amountRaw) > noInvoiceMaxUsd) {
      return NextResponse.json(
        {
          error: `Amount is above the no-invoice route's cap ($${noInvoiceMaxUsd.toLocaleString('en-US')}) — this needs a supporting document instead, not the no-invoice route`,
        },
        { status: 400 }
      );
    }
  }

  const currency = asNullableString(body.currency);
  if (!currency || !/^[A-Z]{3}$/.test(currency)) {
    return NextResponse.json({ error: 'Currency must be a 3-letter ISO code, e.g. USD' }, { status: 400 });
  }
  if (!asNullableString(body.vendorName)) {
    return NextResponse.json({ error: 'Enter the vendor' }, { status: 400 });
  }
  // An invoice-backed request must carry the invoice's own number and date
  // (a no-invoice request has neither). Every request needs somewhere to
  // pay — an IBAN or an account number — and the business need it serves.
  if (!current.noInvoice) {
    if (!asNullableString(body.invoiceNumber)) {
      return NextResponse.json({ error: 'Enter the invoice number' }, { status: 400 });
    }
    const invoiceDate = asNullableString(body.invoiceDate);
    if (!invoiceDate || !/^\d{4}-\d{2}-\d{2}$/.test(invoiceDate) || Number.isNaN(new Date(invoiceDate).getTime())) {
      return NextResponse.json({ error: 'Enter the invoice date' }, { status: 400 });
    }
  }
  if (!asNullableString(body.vendorIban) && !asNullableString(body.vendorAccountNumber)) {
    return NextResponse.json({ error: 'Enter the IBAN or the account number' }, { status: 400 });
  }
  if (!asNullableString(body.description)) {
    return NextResponse.json({ error: 'Describe the business need for this payment' }, { status: 400 });
  }

  // §11 item 6: a structured purpose-of-payment code is required for
  // currencies that need one (seeded: UAH, PLN — see src/lib/purposeCodes.ts).
  const purposeCode = asNullableString(body.purposeCode);
  if (requiresPurposeCode(currency)) {
    if (!purposeCode || !isValidPurposeCode(currency, purposeCode)) {
      return NextResponse.json(
        { error: `Select a valid purpose-of-payment code for ${currency} payments` },
        { status: 400 }
      );
    }
  }

  const data: Record<string, unknown> = { amount: amountRaw, currency };
  const changedFields: Record<string, { from: unknown; to: unknown }> = {};

  for (const key of EDITABLE_TEXT_FIELDS) {
    // currency and costCentreId get their own diff entries below —
    // currency because it also needs amount's special handling, and
    // costCentreId because a raw UUID in the journal is meaningless (see
    // the resolved "costCentre" entry further down).
    if (key === 'currency' || key === 'costCentreId') continue;
    const next = asNullableString(body[key]);
    data[key] = next;
    const prev = (current as unknown as Record<string, unknown>)[key];
    if ((prev ?? null) !== next) changedFields[key] = { from: prev ?? null, to: next };
  }
  data.costCentreId = asNullableString(body.costCentreId);
  {
    const prevCurrency = current.currency;
    if ((prevCurrency ?? null) !== currency) changedFields.currency = { from: prevCurrency ?? null, to: currency };
  }
  {
    const prevAmount = current.amount ? current.amount.toString() : null;
    if (prevAmount !== amountRaw) changedFields.amount = { from: prevAmount, to: amountRaw };
  }

  for (const key of EDITABLE_DATE_FIELDS) {
    const raw = asNullableString(body[key]);
    const next = raw ? new Date(raw) : null;
    data[key] = next;
    const prev = (current as unknown as Record<string, Date | null>)[key];
    const prevIso = prev ? prev.toISOString().slice(0, 10) : null;
    if (prevIso !== raw) changedFields[key] = { from: prevIso, to: raw };
  }

  // §5: every request is coded to a cost centre — it decides who approves.
  const nextCostCentreId = data.costCentreId as string | null;
  if (!nextCostCentreId) {
    return NextResponse.json({ error: 'Select the cost centre this payment is for' }, { status: 400 });
  }
  if (nextCostCentreId !== current.costCentreId) {
    const label = (cc: { name: string; ownerName: string } | null) => (cc ? `${cc.name} (${cc.ownerName})` : null);
    const [prevCostCentre, nextCostCentre] = await Promise.all([
      current.costCentreId ? prisma.costCentre.findUnique({ where: { id: current.costCentreId } }) : null,
      nextCostCentreId ? prisma.costCentre.findUnique({ where: { id: nextCostCentreId } }) : null,
    ]);
    if (!nextCostCentre || !nextCostCentre.active) {
      return NextResponse.json({ error: 'Select a valid, active cost centre' }, { status: 400 });
    }
    changedFields.costCentre = { from: label(prevCostCentre), to: label(nextCostCentre) };
  }

  // §5: "a request keeps the configuration it started under" — stamped
  // here so a threshold the CEO/CFO raises later never pulls this request
  // into a different routing decision than the one it was confirmed under.
  const latestConfigVersion = await prisma.configVersion.findFirst({ orderBy: { id: 'desc' } });
  data.configVersionId = latestConfigVersion?.id ?? null;

  const actor = user.name;

  // Phase 2: match the confirmed vendor + bank fields against the
  // beneficiary registry before the request reaches the FC's desk.
  const { beneficiary, status: beneficiaryStatus } = await matchBeneficiary({
    vendorName: data.vendorName as string,
    iban: data.vendorIban as string | null,
    accountNumber: data.vendorAccountNumber as string | null,
    swift: data.vendorSwift as string | null,
    bankCode: data.vendorBankCode as string | null,
    bankName: data.vendorBankName as string | null,
    bankAddress: data.vendorBankAddress as string | null,
  });
  data.beneficiaryId = beneficiary.id;
  data.beneficiaryStatus = beneficiaryStatus;

  // §5 "Mandate matching": run against the just-resolved beneficiary. A
  // MATCHED draw's coding (cost centre) overrides whatever the requester
  // picked — "extraction's guesses are discarded for a mandated request;
  // the mandate's values are the approved ones" — and skips Owner Approval
  // entirely, since the mandate already carries that signature.
  //
  // §9a: "A no-invoice request never matches a mandate. mandate_state is
  // forced to none, because a mandate draw is evidenced by the document
  // that arrives each period, and a request with no document is not a
  // draw." (This demo doesn't implement the design's `mandate_shadow`
  // follow-on check for a no-invoice payment against a contractor who
  // separately has an active mandate.)
  const mandateMatch = current.noInvoice
    ? { mandateId: null, mandateName: null, mandateState: 'NONE' as const, variancePct: null, reasons: [], costCentre: null }
    : await matchMandate({
        beneficiaryId: beneficiary.id,
        currency,
        amount: amountRaw,
        refDate: (data.invoiceDate as Date | null) ?? new Date(),
      });
  data.mandateId = mandateMatch.mandateId;
  data.mandateState = mandateMatch.mandateState;
  data.mandateVariancePct = mandateMatch.variancePct;

  let effectiveCostCentreId = nextCostCentreId;
  if (mandateMatch.mandateState === 'MATCHED' && mandateMatch.costCentre) {
    effectiveCostCentreId = mandateMatch.costCentre.id;
    data.costCentreId = effectiveCostCentreId;
    if (effectiveCostCentreId !== current.costCentreId) {
      changedFields.costCentre = {
        from: changedFields.costCentre?.from ?? null,
        to: `${mandateMatch.costCentre.name} (${mandateMatch.costCentre.ownerName}) — via mandate "${mandateMatch.mandateName}"`,
      };
    } else {
      delete changedFields.costCentre;
    }
  }

  // §5: a request goes to its cost centre's budget owner first. "An
  // unmapped cost centre never strands a request": with no active Budget
  // Owner account behind it, it skips straight to FC Review and
  // ownerUnmapped forces a CFO approval later (src/lib/cfoTrigger.ts). A
  // matched mandate draw always skips the owner — "the mandate already
  // carries this signature."
  const effectiveCostCentre = await prisma.costCentre.findUniqueOrThrow({ where: { id: effectiveCostCentreId } });
  const ownerUnmapped = mandateMatch.mandateState !== 'MATCHED' && !(await findCostCentreOwner(effectiveCostCentre));
  data.ownerUnmapped = ownerUnmapped;
  const target = mandateMatch.mandateState === 'MATCHED' || ownerUnmapped ? 'FC_REVIEW' : 'OWNER_APPROVAL';

  try {
    const updated = await transition({
      requestId: id,
      to: target,
      actor,
      eventType: 'confirmed',
      comment:
        mandateMatch.mandateState === 'MATCHED'
          ? `Requester reviewed the pre-filled fields, corrected them where needed, and confirmed the request — matched against mandate "${mandateMatch.mandateName}", so it skips the owner and goes straight to FC Review.`
          : ownerUnmapped
            ? `Requester reviewed the pre-filled fields, corrected them where needed, and confirmed the request — ${effectiveCostCentre.name} has no active budget owner account, so it goes straight to FC Review and will need a CFO approval.`
            : 'Requester reviewed the pre-filled fields, corrected them where needed, and confirmed the request — it goes to the budget owner first.',
      data,
      changedFields: Object.keys(changedFields).length ? changedFields : undefined,
    });

    const beneficiaryComment: Record<typeof beneficiaryStatus, string> = {
      NEW: 'First payment on file to this vendor — the beneficiary record is not yet verified.',
      MATCHED: "Bank details match this vendor's verified record.",
      MISMATCH: "Bank details differ from this vendor's last known record — flagged for verification.",
    };
    await appendEvent({
      requestId: id,
      eventType: 'beneficiary_matched',
      actor: 'system',
      comment: beneficiaryComment[beneficiaryStatus],
    });

    return NextResponse.json(updated);
  } catch (err) {
    if (err instanceof TransitionError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    throw err;
  }
}
