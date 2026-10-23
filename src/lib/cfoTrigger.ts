// §5 stage 3 ("Stage 3 triggers"): "stage_triggers is a small table read at
// the end of FC Review ... the lowest-ordered matching approval row wins;
// otherwise any matching release row applies, and approval always
// supersedes release." This demo has no stage_triggers table — one of
// its seeded rows depends on a feature that doesn't exist here at all (a
// budgeted_declared field) — so only the rows
// whose data genuinely exists are evaluated, hardcoded here rather than as
// editable config rows. This matches the design doc's own observation that
// "Finance maintains values; nobody maintains rules" — the threshold and
// category-list *values* are still fully editable through routing_config
// (src/lib/routingConfig.ts); which signals exist and what mode they mean
// are not.

import { getConfigValue } from './routingConfig';
import type { CfoMode, MandateState } from '@prisma/client';

export interface CfoTriggerInput {
  costCentreName: string | null;
  beneficiaryStatus: 'NEW' | 'MATCHED' | 'MISMATCH' | null;
  amount: string | null; // this demo has no FX conversion — see roles.ts's own disclosed simplification
  mandateState: MandateState | null;
  mandateVariancePct: number | null;
  noInvoice: boolean;
  ownerUnmapped: boolean;
}

export interface CfoTriggerResult {
  mode: CfoMode | null;
  reasons: string[];
}

export async function evaluateCfoTrigger(input: CfoTriggerInput): Promise<CfoTriggerResult> {
  const [approvalCategories, releaseCategories, approvalThreshold, releaseThreshold] = await Promise.all([
    getConfigValue<string[]>('cfo_approval_categories'),
    getConfigValue<string[]>('cfo_release_categories'),
    getConfigValue<number | null>('cfo_approval_threshold_usd'),
    getConfigValue<number>('cfo_release_threshold_usd'),
  ]);
  const amountNum = input.amount ? Number.parseFloat(input.amount) : null;
  const amount = amountNum !== null && !Number.isNaN(amountNum) ? amountNum : null;

  const approvalReasons: string[] = [];
  // §9a: "no_invoice = true is a reserved stage-3 trigger, so the chain
  // always ends at CFO Decision in approval mode regardless of amount,
  // category or configuration. Nobody can switch this trigger off" —
  // true here too, since it's checked first and unconditionally, with no
  // config key backing it.
  if (input.noInvoice) {
    approvalReasons.push('No invoice (§9a) — reserved CFO approval, always required');
  }
  // §5: "a cost centre with no mapped budget owner" — nobody else had the
  // standing to approve this spend (set at confirmation).
  if (input.ownerUnmapped) {
    approvalReasons.push(`No budget owner mapped for cost centre "${input.costCentreName ?? '—'}" — reserved CFO approval`);
  }
  if (input.costCentreName && approvalCategories.includes(input.costCentreName)) {
    approvalReasons.push(`Cost centre "${input.costCentreName}" always requires CFO approval`);
  }
  if (input.beneficiaryStatus === 'MISMATCH') {
    approvalReasons.push("Beneficiary bank details changed since this vendor's last known record");
  }
  if (input.mandateState === 'DEVIATED') {
    const variance =
      input.mandateVariancePct !== null
        ? ` (variance ${input.mandateVariancePct >= 0 ? '+' : ''}${input.mandateVariancePct.toFixed(1)}%)`
        : '';
    approvalReasons.push(`Mandate deviation${variance}`);
  }
  if (approvalThreshold !== null && amount !== null && amount >= approvalThreshold) {
    approvalReasons.push(`Amount is at or above the CFO approval threshold ($${approvalThreshold.toLocaleString('en-US')})`);
  }
  if (approvalReasons.length) return { mode: 'APPROVAL', reasons: approvalReasons };

  const releaseReasons: string[] = [];
  if (input.costCentreName && releaseCategories.includes(input.costCentreName)) {
    releaseReasons.push(`Cost centre "${input.costCentreName}" always requires CFO release`);
  }
  if (amount !== null && amount >= releaseThreshold) {
    releaseReasons.push(`Amount is at or above the CFO release threshold ($${releaseThreshold.toLocaleString('en-US')})`);
  }
  if (releaseReasons.length) return { mode: 'RELEASE', reasons: releaseReasons };

  return { mode: null, reasons: [] };
}
