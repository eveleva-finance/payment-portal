// Who may act at each step is decided by the signed-in user's role (see
// src/lib/permissions.ts) — this file only keeps the one amount rule the
// Vendor Administrator step needs.
//
// §6b segregation of duties ("the Vendor Administrator must not also hold
// payment_ops, and must not be a budget owner or the CFO") holds by
// construction here: every user has exactly one role (src/lib/users.ts),
// and a cost centre's owner must be a Budget Owner user
// (src/lib/costCentres.ts). Simplification: the design's additive roles
// with exclusions checked at assignment aren't modelled.

// §6a: "a second verifier and a callback" above this amount. The threshold
// itself lives in routing_config (`vendor_two_verifier_threshold_usd` —
// see src/lib/routingConfig.ts), editable by the CEO/CFO. The design doc
// computes this against `amount_usd`; this demo has no FX conversion (an
// open question in the design doc itself, see §12 item 15), so it's
// applied to the request's amount as entered, regardless of currency.
export function needsSecondVerifier(amount: string | null | undefined, thresholdUsd: number): boolean {
  if (!amount) return false;
  const n = Number.parseFloat(amount);
  return !Number.isNaN(n) && n >= thresholdUsd;
}

// A request's bank details count as verified once its beneficiary record
// is — and, for a new or changed vendor at or above the threshold, also
// second-verified (the same gate the FC's Approve waits on). Used to show
// verified payments in green on the request page and the Requests list.
export function isBeneficiaryVerified(
  request: {
    beneficiaryStatus: string | null;
    amount: string | null | undefined;
    beneficiary: { verified: boolean; secondVerifiedBy: string | null } | null;
  },
  thresholdUsd: number
): boolean {
  if (!request.beneficiary?.verified) return false;
  const newOrChanged = request.beneficiaryStatus === 'NEW' || request.beneficiaryStatus === 'MISMATCH';
  return !(newOrChanged && needsSecondVerifier(request.amount, thresholdUsd) && !request.beneficiary.secondVerifiedBy);
}
