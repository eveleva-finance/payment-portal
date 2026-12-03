// What each role can do in the app, for the Users admin screen. The
// checks themselves live in src/lib/permissions.ts — keep these
// descriptions in step with it.
import type { UserRole } from '@prisma/client';

export const USER_ROLES: UserRole[] = [
  'SUPER_ADMIN',
  'CEO',
  'CFO',
  'DEPUTY_CFO',
  'FINANCIAL_CONTROLLER',
  'VENDOR_ADMINISTRATOR',
  'BUDGET_OWNER',
  'PAYMENT_OFFICER',
  'REQUESTER',
];

export const ROLE_LABELS: Record<UserRole, string> = {
  SUPER_ADMIN: 'Super Admin',
  CEO: 'CEO',
  CFO: 'CFO',
  DEPUTY_CFO: 'Deputy CFO',
  FINANCIAL_CONTROLLER: 'Financial Controller',
  VENDOR_ADMINISTRATOR: 'Vendor Administrator',
  BUDGET_OWNER: 'Budget Owner',
  PAYMENT_OFFICER: 'Payment Officer',
  REQUESTER: 'Requester',
};

export const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  SUPER_ADMIN: 'Invites users and assigns roles at /users; gives Budget Owners their departments. Approves nothing.',
  CEO: 'Edits Thresholds; activates/revokes the Deputy CFO.',
  CFO: 'Decides at CFO Decision (release or approval); signs off, suspends and reactivates mandates; edits Thresholds; activates/revokes the Deputy CFO; adds cost centres.',
  DEPUTY_CFO: 'Acts exactly like the CFO, but only while the CEO or CFO has the deputy activated (Delegation page).',
  FINANCIAL_CONTROLLER: 'Acts at FC Review — approve, reject, return for correction, re-code the cost centre. Adds cost centres.',
  VENDOR_ADMINISTRATOR: "Verifies a new or changed vendor's bank details — never on a request they raised themselves.",
  BUDGET_OWNER: 'Approves, rejects or returns requests for the cost centre(s) they own; delegates them while away; creates mandates for them.',
  PAYMENT_OFFICER: 'Marks approved requests as paid, with the date the payment was made. Approves nothing.',
  REQUESTER: 'Raises requests and confirms their own. (Every role can raise requests — this one does nothing else.)',
};
