// Phase 2 (demo slice): a stand-in for §6b's vendor_admin_assignments table —
// the one named person (and a named deputy) who alone may verify a
// beneficiary's bank details. This demo has no user/auth system at all, so
// the list is a hardcoded seed rather than an admin screen; a real
// deployment would move this into a table the CEO/CFO assign, with
// `activated_by`/`starts_on`/`ends_on` columns per the design doc.
export interface VendorAdministrator {
  name: string;
  isDeputy: boolean;
}

export const VENDOR_ADMINISTRATORS: VendorAdministrator[] = [
  { name: 'Jordan Blake', isDeputy: false },
  { name: 'Casey Lin', isDeputy: true },
];

export function isVendorAdministrator(name: string): boolean {
  const n = name.trim().toLowerCase();
  return VENDOR_ADMINISTRATORS.some((a) => a.name.toLowerCase() === n);
}

// §6a: "a second verifier and a callback" above this amount. The threshold
// itself now lives in routing_config (`vendor_two_verifier_threshold_usd` —
// see src/lib/routingConfig.ts), editable by the CEO/CFO instead of
// hardcoded here. The design doc computes this against `amount_usd`; this
// demo has no FX conversion (an open question in the design doc itself, see
// §12 item 15), so it's applied to the request's amount as entered,
// regardless of currency.
export function needsSecondVerifier(amount: string | null | undefined, thresholdUsd: number): boolean {
  if (!amount) return false;
  const n = Number.parseFloat(amount);
  return !Number.isNaN(n) && n >= thresholdUsd;
}

// §6b segregation of duties: "The Vendor Administrator must not also hold
// payment_ops, and must not be a budget owner or the CFO. Being the FC is
// acceptable." This demo has no user/role-assignment system at all, so
// there's no screen where assigning one of these roles could be refused
// in real time (that's §6b's actual control). The closest honest stand-in
// is a static invariant over two hardcoded name lists, checked once at
// module load — it would fail loudly if someone "assigned" a Vendor
// Administrator who also appears in the restricted-role seed below. A
// real deployment enforces this as a DB constraint or an application
// check at role-assignment time, not an import-time assertion.
export const RESTRICTED_ROLE_HOLDERS = ['Avery Chen', 'Morgan Reyes', 'Sam Osei']; // payment_ops / budget owner / CFO, demo seed

// §3's routing_config ("editable by the CEO and the CFO and by nobody
// else") and §5 stage 3 (the CFO Decision stage itself). Same
// hardcoded-named-person stand-in as VENDOR_ADMINISTRATORS and the
// cost-centre budget owners above — this demo has no real role/auth system
// to check a CEO/CFO assignment against instead.
export const CEO_NAME = 'Dana Whitfield';
export const CFO_NAME = 'Sam Osei';
export const ROUTING_CONFIG_EDITORS = [CEO_NAME, CFO_NAME];

export function isRoutingConfigEditor(name: string): boolean {
  const n = name.trim().toLowerCase();
  return ROUTING_CONFIG_EDITORS.some((e) => e.toLowerCase() === n);
}

export function isCfo(name: string): boolean {
  return name.trim().toLowerCase() === CFO_NAME.toLowerCase();
}

// §7 "The Deputy CFO sees the same console" — one named deputy, activated
// through src/lib/delegation.ts's CfoDeputyActivation (mode standing/
// absence). This constant is just the identity; whether the deputy may
// currently act is a DB-backed check (`isCfoOrActiveDeputy` in
// src/lib/delegation.ts), unlike the plain-sync `isCfo` above.
export const DEPUTY_CFO_NAME = 'Priya Kapoor';

function assertSegregationOfDuties(): void {
  const conflicts = VENDOR_ADMINISTRATORS.filter((a) =>
    RESTRICTED_ROLE_HOLDERS.some((r) => r.toLowerCase() === a.name.toLowerCase())
  );
  if (conflicts.length) {
    throw new Error(
      `Segregation of duties violated: ${conflicts
        .map((a) => a.name)
        .join(', ')} cannot be both a Vendor Administrator and hold payment_ops/budget-owner/CFO (§6b)`
    );
  }
}
assertSegregationOfDuties();
