import { prisma } from '@/lib/db';
import { listOwnerDelegations, listCfoDeputyActivations } from '@/lib/delegation';
import { formatDate, formatDateTime } from '@/lib/labels';
import OwnerDelegationCreateModal from '@/components/OwnerDelegationCreateModal';
import CfoDeputyActivateModal from '@/components/CfoDeputyActivateModal';
import CfoDeputyRevokeAction from '@/components/CfoDeputyRevokeAction';
import { requireUser } from '@/lib/auth';
import { isCeoOrCfo, sameName } from '@/lib/permissions';

export const dynamic = 'force-dynamic';

export default async function DelegationsPage() {
  const me = await requireUser();
  const [ownerDelegations, cfoActivations, activeCostCentres, otherUsers] = await Promise.all([
    listOwnerDelegations(),
    listCfoDeputyActivations(),
    prisma.costCentre.findMany({ where: { active: true }, orderBy: { name: 'asc' } }),
    prisma.user.findMany({
      where: { active: true, id: { not: me.id }, role: { not: 'SUPER_ADMIN' } },
      orderBy: { name: 'asc' },
      select: { id: true, name: true },
    }),
  ]);
  const myCostCentres =
    me.role === 'BUDGET_OWNER' ? activeCostCentres.filter((cc) => sameName(cc.ownerName, me.name)) : [];
  const canManageDeputy = isCeoOrCfo(me);

  return (
    <>
      <h1>Delegation</h1>
      <p className="lead">
        §7 &quot;Delegation&quot; and &quot;The Deputy CFO sees the same console&quot; — standing in for a budget
        owner or the CFO without stalling their cost centre or the CFO Decision queue while they&apos;re away.
      </p>

      <section className="panel">
        <div className="panel-head">
          <h2>All owner delegations</h2>
          {myCostCentres.length ? (
            <OwnerDelegationCreateModal
              costCentres={myCostCentres.map((cc) => ({ id: cc.id, name: cc.name, ownerName: cc.ownerName }))}
              delegates={otherUsers}
            />
          ) : (
            <span className="hint">Only a budget owner can delegate their own cost centres.</span>
          )}
        </div>
        {ownerDelegations.length === 0 ? (
          <div className="empty-state">No delegations yet.</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>From</th>
                <th>To</th>
                <th>Cost centre</th>
                <th>Window</th>
                <th>Created</th>
              </tr>
            </thead>
            <tbody>
              {ownerDelegations.map((d) => (
                <tr key={d.id}>
                  <td>{d.fromOwnerName}</td>
                  <td>{d.toName}</td>
                  <td>{d.costCentre ? d.costCentre.name : 'All cost centres owned'}</td>
                  <td className="muted">
                    {formatDate(d.startsOn)} – {formatDate(d.endsOn)}
                  </td>
                  <td className="muted">{formatDateTime(d.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Deputy activation history</h2>
          {canManageDeputy ? (
            <CfoDeputyActivateModal />
          ) : (
            <span className="hint">Only the CEO or the CFO can activate the Deputy CFO.</span>
          )}
        </div>
        {cfoActivations.length === 0 ? (
          <div className="empty-state">The deputy has never been activated.</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Mode</th>
                <th>Window</th>
                <th>Activated by</th>
                <th>Reason</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {cfoActivations.map((a) => {
                // startsOn/endsOn are @db.Date (midnight, no time-of-day) —
                // compare against a midnight "today" too, or a same-day
                // window reads as already expired for the rest of the day.
                const today = new Date();
                today.setUTCHours(0, 0, 0, 0);
                const active =
                  !a.revokedAt &&
                  (a.mode === 'STANDING' || (a.startsOn && a.endsOn && a.startsOn <= today && a.endsOn >= today));
                return (
                  <tr key={a.id}>
                    <td>{a.mode}</td>
                    <td className="muted">{a.startsOn && a.endsOn ? `${formatDate(a.startsOn)} – ${formatDate(a.endsOn)}` : '—'}</td>
                    <td>{a.activatedBy}</td>
                    <td>{a.reason}</td>
                    <td>
                      <span className={`status-pill ${active ? 'status-APPROVED' : 'status-REJECTED'}`}>
                        {a.revokedAt ? 'Revoked' : active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td>{!a.revokedAt && canManageDeputy && <CfoDeputyRevokeAction activationId={a.id} />}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
