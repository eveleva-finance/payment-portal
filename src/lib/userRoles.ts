// What each real-login role can actually do in the app, for the Users
// admin screen — this is documentation, not an enforcement list. Only the
// Super Admin role is checked against a session today (/users itself); the
// rest describe the same named-person roles src/lib/roles.ts and the
// per-cost-centre owner already gate by typed name (not yet by session —
// see schema.prisma's note above the User model).
import type { UserRole } from '@prisma/client';

export const USER_ROLES: UserRole[] = [
  'SUPER_ADMIN',
  'CEO',
  'CFO',
  'FINANCIAL_CONTROLLER',
  'VENDOR_ADMINISTRATOR',
  'BUDGET_OWNER',
  'REQUESTER',
];

export const ROLE_LABELS: Record<UserRole, string> = {
  SUPER_ADMIN: 'Super Admin',
  CEO: 'CEO',
  CFO: 'CFO',
  FINANCIAL_CONTROLLER: 'Financial Controller',
  VENDOR_ADMINISTRATOR: 'Vendor Administrator',
  BUDGET_OWNER: 'Budget Owner',
  REQUESTER: 'Requester',
};

export const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  SUPER_ADMIN: 'Invites users and assigns roles at /users. Nothing else is role-specific for them.',
  CEO: 'Edits Thresholds & routing_config; activates/revokes the CFO deputy.',
  CFO: 'Decides at the CFO Decision stage; signs off new mandates and suspends/reactivates them.',
  FINANCIAL_CONTROLLER: 'Acts at FC Review — approve, reject, return for correction, re-code the cost centre.',
  VENDOR_ADMINISTRATOR: "Verifies a beneficiary's bank details when new or changed (§6b).",
  BUDGET_OWNER: 'Approves, rejects or returns requests for the cost centre(s) they own.',
  REQUESTER: 'Uploads invoices and confirms requests before they go for review.',
};
