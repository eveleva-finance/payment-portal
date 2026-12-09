import { notFound } from 'next/navigation';
import { prisma } from '@/lib/db';
import { getConfigValue } from '@/lib/routingConfig';
import { evaluateCfoTrigger } from '@/lib/cfoTrigger';
import { requireUser } from '@/lib/auth';
import {
  isRequesterOf,
  ownerApprovalRight,
  isFinancialController,
  canVerifyBeneficiary,
  canActAsCfo,
  canMarkPaid,
  canViewRequest,
} from '@/lib/permissions';
import RequestDetail, {
  type SerializedRequest,
  type SerializedEvent,
  type SerializedCostCentre,
  type ViewerRights,
} from '@/components/RequestDetail';
import { ownerOf } from '@/lib/labels';
import { canChangePayerEntity } from '@/lib/payerEntities';

export const dynamic = 'force-dynamic';

export default async function RequestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await requireUser();
  const [request, activeCostCentres, vendorTwoVerifierThresholdUsd, budgetOwners, payerEntities] = await Promise.all([
    prisma.paymentRequest.findUnique({
      where: { id },
      include: {
        events: { orderBy: { seq: 'asc' } },
        beneficiary: true,
        paymentInstruction: true,
        costCentre: true,
        mandate: true,
        payerEntity: true,
      },
    }),
    prisma.costCentre.findMany({ where: { active: true }, orderBy: { name: 'asc' } }),
    getConfigValue<number>('vendor_two_verifier_threshold_usd'),
    prisma.user.findMany({ where: { role: 'BUDGET_OWNER', active: true }, select: { name: true } }),
    prisma.payerEntity.findMany({ where: { active: true }, orderBy: { name: 'asc' }, select: { id: true, name: true } }),
  ]);
  if (!request || !(await canViewRequest(me, request))) notFound();

  const ownerNames = new Set(budgetOwners.map((u) => u.name.toLowerCase()));
  const costCentres: SerializedCostCentre[] = activeCostCentres.map((cc) => ({
    id: cc.id,
    name: cc.name,
    ownerName: ownerOf(cc),
    ownerMapped: !!cc.ownerName && ownerNames.has(cc.ownerName.toLowerCase()),
  }));

  const ownerRight = request.costCentre
    ? await ownerApprovalRight(me, request.costCentre)
    : { allowed: false, asDelegate: false };
  const viewer: ViewerRights = {
    name: me.name,
    canConfirm: isRequesterOf(me, request),
    canOwnerReview: ownerRight.allowed,
    ownerReviewAsDelegate: ownerRight.asDelegate,
    canFcReview: isFinancialController(me),
    canVerify: canVerifyBeneficiary(me, request),
    canCfoDecide: await canActAsCfo(me),
    canMarkPaid: canMarkPaid(me),
    canChangePayerEntity: canChangePayerEntity(me, request),
  };
  const approvedEvent = [...request.events].reverse().find((e) => e.toStatus === 'APPROVED');

  const events: SerializedEvent[] = request.events.map((e) => ({
    id: e.id.toString(),
    seq: e.seq,
    eventType: e.eventType,
    fromStatus: e.fromStatus,
    toStatus: e.toStatus,
    actor: e.actor,
    comment: e.comment,
    changedFields: e.changedFields as Record<string, unknown> | null,
    occurredAt: e.occurredAt.toISOString(),
  }));

  const serialized: SerializedRequest = {
    id: request.id,
    payerEntity: request.payerEntity ? { id: request.payerEntity.id, name: request.payerEntity.name } : null,
    number: request.number,
    status: request.status,
    paymentStatus: request.paymentStatus,
    paidOn: request.paidOn ? request.paidOn.toISOString().slice(0, 10) : null,
    paidBy: request.paidBy,
    approvedAt: approvedEvent ? approvedEvent.occurredAt.toISOString() : null,
    payOn: request.payOn ? request.payOn.toISOString().slice(0, 10) : null,
    payUrgent: request.payUrgent,
    payScheduledBy: request.payScheduledBy,
    // Whether the FC's Approve passes it on to the CFO (who then schedules
    // the payment) or approves it outright — the same check review/route.ts
    // makes, so the FC is only asked for a payment date when it's theirs.
    fcApproveGoesToCfo:
      request.status === 'FC_REVIEW' &&
      !!(
        await evaluateCfoTrigger({
          costCentreName: request.costCentre?.name ?? null,
          beneficiaryStatus: request.beneficiaryStatus,
          amount: request.amount?.toString() ?? null,
          mandateState: request.mandateState,
          mandateVariancePct: request.mandateVariancePct ? Number(request.mandateVariancePct) : null,
          noInvoice: request.noInvoice,
          ownerUnmapped: request.ownerUnmapped,
        })
      ).mode,
    fileName: request.fileName,
    fileBytes: request.fileBytes,
    fileSha256: request.fileSha256,
    noInvoice: request.noInvoice,
    noInvoiceReasonCode: request.noInvoiceReasonCode,
    noInvoiceNote: request.noInvoiceNote,
    vendorName: request.vendorName,
    vendorTaxId: request.vendorTaxId,
    vendorIban: request.vendorIban,
    vendorAccountNumber: request.vendorAccountNumber,
    vendorSwift: request.vendorSwift,
    vendorBankCode: request.vendorBankCode,
    vendorBankName: request.vendorBankName,
    vendorBankAddress: request.vendorBankAddress,
    invoiceNumber: request.invoiceNumber,
    invoiceDate: request.invoiceDate ? request.invoiceDate.toISOString().slice(0, 10) : null,
    dueDate: request.dueDate ? request.dueDate.toISOString().slice(0, 10) : null,
    amount: request.amount ? request.amount.toString() : null,
    currency: request.currency,
    description: request.description,
    purposeCode: request.purposeCode,
    costCentreId: request.costCentreId,
    costCentre: request.costCentre
      ? { id: request.costCentre.id, name: request.costCentre.name, ownerName: ownerOf(request.costCentre) }
      : null,
    cfoMode: request.cfoMode,
    cfoTriggerReasons: (request.cfoTriggerReasons as string[] | null) ?? null,
    mandateState: request.mandateState,
    mandateVariancePct: request.mandateVariancePct ? request.mandateVariancePct.toString() : null,
    mandate: request.mandate ? { id: request.mandate.id, name: request.mandate.name } : null,
    extractionConfidence: (request.extractionConfidence as Record<string, number> | null) ?? null,
    requesterName: request.requesterName,
    fcName: request.fcName,
    rejectReason: request.rejectReason,
    beneficiaryStatus: request.beneficiaryStatus,
    beneficiary: request.beneficiary
      ? {
          id: request.beneficiary.id,
          vendorName: request.beneficiary.vendorName,
          verified: request.beneficiary.verified,
          verifiedBy: request.beneficiary.verifiedBy,
          verifiedAt: request.beneficiary.verifiedAt ? request.beneficiary.verifiedAt.toISOString() : null,
          secondVerifiedBy: request.beneficiary.secondVerifiedBy,
          secondVerifiedAt: request.beneficiary.secondVerifiedAt
            ? request.beneficiary.secondVerifiedAt.toISOString()
            : null,
        }
      : null,
    paymentInstruction: request.paymentInstruction
      ? {
          rail: request.paymentInstruction.rail,
          paymentMeansRail: request.paymentInstruction.paymentMeansRail,
          paymentMeansLabel: request.paymentInstruction.paymentMeansLabel,
          purposeCode: request.paymentInstruction.purposeCode,
          validationStatus: request.paymentInstruction.validationStatus,
          validationErrors: (request.paymentInstruction.validationErrors as string[] | null) ?? null,
        }
      : null,
    createdAt: request.createdAt.toISOString(),
    updatedAt: request.updatedAt.toISOString(),
    events,
  };

  return (
    <RequestDetail
      request={serialized}
      costCentres={costCentres}
      vendorTwoVerifierThresholdUsd={vendorTwoVerifierThresholdUsd}
      viewer={viewer}
      payerEntities={payerEntities}
    />
  );
}
