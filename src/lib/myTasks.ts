// "What's waiting on me": the requests and mandates the signed-in user can
// act on right now, for the sidebar counters and the "Needs your action"
// block on the Requests page. Built from the same rules the Route Handlers
// enforce (src/lib/permissions.ts) — it only points the way, it never grants
// anything.

import type { CurrentUser } from './auth';
import { prisma } from './db';
import { canActAsCfo, canVerifyBeneficiary, isFinancialController, ownerApprovalRight, sameName } from './permissions';
import { needsSecondVerifier } from './roles';
import { getConfigValue } from './routingConfig';

export interface TaskRequest {
  id: string;
  number: number;
  vendorName: string | null;
}

export interface TaskGroup {
  key: string;
  label: string; // completes "N request(s) …", e.g. "waiting for your CFO decision"
  requests: TaskRequest[];
  listHref: string; // the Requests list showing them, for when there's more than one
}

export interface MyTasks {
  groups: TaskGroup[];
  requestCount: number; // distinct requests across all groups
  mandatesToSignOff: number;
}

const TASK_SELECT = { id: true, number: true, vendorName: true } as const;
const NEWEST_FIRST = { number: 'desc' } as const;

export async function getMyTasks(user: CurrentUser): Promise<MyTasks> {
  const groups: TaskGroup[] = [];

  // Everyone can raise requests: their own drafts, and ones sent back to them.
  const own = await prisma.paymentRequest.findMany({
    where: { status: 'AWAITING_CONFIRMATION', requesterName: { equals: user.name, mode: 'insensitive' } },
    select: TASK_SELECT,
    orderBy: NEWEST_FIRST,
  });
  groups.push({
    key: 'confirm',
    label: 'waiting for you to review and confirm',
    requests: own,
    listHref: `/?status=awaiting-confirmation&requester=${encodeURIComponent(user.name)}`,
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
      label: 'waiting for your approval as budget owner',
      listHref: `/?status=owner-approval${mine.length === 1 ? `&costCentre=${mine[0]}` : ''}`,
      requests: await prisma.paymentRequest.findMany({
        where: { status: 'OWNER_APPROVAL', costCentreId: { in: mine } },
        select: TASK_SELECT,
        orderBy: NEWEST_FIRST,
      }),
    });
  }

  if (isFinancialController(user)) {
    groups.push({
      key: 'fc',
      label: 'waiting for your Financial Controller review',
      listHref: '/?status=fc-review',
      requests: await prisma.paymentRequest.findMany({
        where: { status: 'FC_REVIEW' },
        select: TASK_SELECT,
        orderBy: NEWEST_FIRST,
      }),
    });
  }

  // Vendor Administrator: a new/changed vendor's bank details still to be
  // verified — the first check, or the second one by someone else.
  if (user.role === 'VENDOR_ADMINISTRATOR') {
    const threshold = await getConfigValue<number>('vendor_two_verifier_threshold_usd');
    const candidates = await prisma.paymentRequest.findMany({
      where: { status: 'FC_REVIEW', beneficiaryStatus: { in: ['NEW', 'MISMATCH'] } },
      select: { ...TASK_SELECT, requesterName: true, amount: true, beneficiary: true },
      orderBy: NEWEST_FIRST,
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
      label: 'waiting for you to verify the bank details',
      listHref: '/?status=fc-review',
      requests: toVerify.map((r) => ({ id: r.id, number: r.number, vendorName: r.vendorName })),
    });
  }

  let mandatesToSignOff = 0;
  if (await canActAsCfo(user)) {
    groups.push({
      key: 'cfo',
      label: 'waiting for your CFO decision',
      listHref: '/?status=cfo-decision',
      requests: await prisma.paymentRequest.findMany({
        where: { status: 'CFO_DECISION' },
        select: TASK_SELECT,
        orderBy: NEWEST_FIRST,
      }),
    });
    mandatesToSignOff = await prisma.mandate.count({ where: { status: 'PENDING_CFO' } });
  }

  const nonEmpty = groups.filter((g) => g.requests.length);
  const requestCount = new Set(nonEmpty.flatMap((g) => g.requests.map((r) => r.id))).size;
  return { groups: nonEmpty, requestCount, mandatesToSignOff };
}
