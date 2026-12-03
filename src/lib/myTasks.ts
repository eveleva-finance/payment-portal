// "What's waiting on me": the requests and mandates the signed-in user can
// act on right now, for the sidebar counters, the task cards and the
// "My queue" tab on the Requests page. Built from the same rules the Route
// Handlers enforce (src/lib/permissions.ts) — it only points the way, it
// never grants anything.
//
// "Waiting since" is the request's updatedAt: a request row is only ever
// updated by transition() (and, once approved, markPaid()) in
// statemachine.ts, so for anything still waiting, updatedAt is when it
// reached its current stage.

import type { CurrentUser } from './auth';
import { prisma } from './db';
import {
  canActAsCfo,
  canMarkPaid,
  canVerifyBeneficiary,
  isFinancialController,
  ownerApprovalRight,
  sameName,
} from './permissions';
import { needsSecondVerifier } from './roles';
import { getConfigValue } from './routingConfig';

export interface TaskGroup {
  key: string; // also the `task` URL parameter that narrows "My queue" to this group
  label: [one: string, many: string]; // card title, e.g. ['CFO decision', 'CFO decisions']
  requestIds: string[];
  oldest: Date; // waiting since — the longest-waiting request in the group
  urgent: number; // how many are marked urgent (to be paid only)
}

export interface MyTasks {
  groups: TaskGroup[];
  requestIds: string[]; // distinct, across all groups — the "My queue" tab
  mandatesToSignOff: number;
  oldestMandate: Date | null;
}

const TASK_SELECT = { id: true, updatedAt: true, payUrgent: true } as const;

export async function getMyTasks(user: CurrentUser): Promise<MyTasks> {
  const groups: {
    key: string;
    label: [string, string];
    requests: { id: string; updatedAt: Date; payUrgent: boolean }[];
  }[] = [];

  // Everyone can raise requests: their own drafts, and ones sent back to them.
  groups.push({
    key: 'confirm',
    label: ['Request to confirm', 'Requests to confirm'],
    requests: await prisma.paymentRequest.findMany({
      where: { status: 'AWAITING_CONFIRMATION', requesterName: { equals: user.name, mode: 'insensitive' } },
      select: TASK_SELECT,
    }),
  });

  // Owner Approval: the cost centres this user owns or holds a delegation for.
  const costCentres = await prisma.costCentre.findMany({ select: { id: true, ownerName: true } });
  const mine: string[] = [];
  for (const cc of costCentres) {
    if ((await ownerApprovalRight(user, cc)).allowed) mine.push(cc.id);
  }
  if (mine.length) {
    groups.push({
      key: 'owner',
      label: ['Budget owner approval', 'Budget owner approvals'],
      requests: await prisma.paymentRequest.findMany({
        where: { status: 'OWNER_APPROVAL', costCentreId: { in: mine } },
        select: TASK_SELECT,
      }),
    });
  }

  if (isFinancialController(user)) {
    groups.push({
      key: 'fc',
      label: ['FC review', 'FC reviews'],
      requests: await prisma.paymentRequest.findMany({ where: { status: 'FC_REVIEW' }, select: TASK_SELECT }),
    });
  }

  // Vendor Administrator: a new/changed vendor's bank details still to be
  // verified — the first check, or the second one by someone else.
  if (user.role === 'VENDOR_ADMINISTRATOR') {
    const threshold = await getConfigValue<number>('vendor_two_verifier_threshold_usd');
    const candidates = await prisma.paymentRequest.findMany({
      where: { status: 'FC_REVIEW', beneficiaryStatus: { in: ['NEW', 'MISMATCH'] } },
      select: { ...TASK_SELECT, requesterName: true, amount: true, beneficiary: true },
    });
    const toVerify = candidates.filter((r) => {
      const b = r.beneficiary;
      if (!b || !canVerifyBeneficiary(user, r)) return false;
      if (!b.verified) return true;
      return (
        needsSecondVerifier(r.amount?.toString(), threshold) &&
        !b.secondVerifiedBy &&
        !sameName(b.verifiedBy, user.name)
      );
    });
    groups.push({
      key: 'verify',
      label: ['Bank details to verify', 'Bank details to verify'],
      requests: toVerify.map((r) => ({ id: r.id, updatedAt: r.updatedAt, payUrgent: r.payUrgent })),
    });
  }

  // Payment Officer: approved requests still to be paid (waiting since the
  // approval — the last transition).
  if (canMarkPaid(user)) {
    groups.push({
      key: 'pay',
      label: ['To be paid', 'To be paid'],
      requests: await prisma.paymentRequest.findMany({
        where: { status: 'APPROVED', paymentStatus: 'TO_BE_PAID' },
        select: TASK_SELECT,
      }),
    });
  }

  let mandatesToSignOff = 0;
  let oldestMandate: Date | null = null;
  if (await canActAsCfo(user)) {
    groups.push({
      key: 'cfo',
      label: ['CFO decision', 'CFO decisions'],
      requests: await prisma.paymentRequest.findMany({ where: { status: 'CFO_DECISION' }, select: TASK_SELECT }),
    });
    const pending = await prisma.mandate.findMany({
      where: { status: 'PENDING_CFO' },
      select: { createdAt: true },
      orderBy: { createdAt: 'asc' },
    });
    mandatesToSignOff = pending.length;
    oldestMandate = pending[0]?.createdAt ?? null;
  }

  const nonEmpty = groups
    .filter((g) => g.requests.length)
    .map((g) => ({
      key: g.key,
      label: g.label,
      requestIds: g.requests.map((r) => r.id),
      oldest: new Date(Math.min(...g.requests.map((r) => r.updatedAt.getTime()))),
      urgent: g.requests.filter((r) => r.payUrgent).length,
    }));
  const requestIds = [...new Set(nonEmpty.flatMap((g) => g.requestIds))];
  return { groups: nonEmpty, requestIds, mandatesToSignOff, oldestMandate };
}
