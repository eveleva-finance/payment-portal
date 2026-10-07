import { prisma } from '@/lib/db';
import { listOwnerDelegations, listCfoDeputyActivations } from '@/lib/delegation';
import { formatDate, formatDateTime } from '@/lib/labels';
import OwnerDelegationForm from '@/components/OwnerDelegationForm';
import CfoDeputyForm from '@/components/CfoDeputyForm';
import CfoDeputyRevokeAction from '@/components/CfoDeputyRevokeAction';

export const dynamic = 'force-dynamic';

export default async function DelegationsPage() {
  const [ownerDelegations, cfoActivations, activeCostCentres] = await Promise.all([
    listOwnerDelegations(),
    listCfoDeputyActivations(),
    prisma.costCentre.findMany({ where: { active: true }, orderBy: { name: 'asc' } }),
  ]);

  return (
    <>
      <h1>Delegation</h1>
      <p className="lead">
        §7 &quot;Delegation&quot; and &quot;The Deputy CFO sees the same console&quot; — standing in for a budget
        owner or the CFO without stalling their cost centre or the CFO Decision queue while they&apos;re away.
      </p>

      <section className="panel panel-form">
        <h2>Budget owner delegation</h2>
        <OwnerDelegationForm
          costCentres={activeCostCentres.map((cc) => ({ id: cc.id, name: cc.name, ownerName: cc.ownerName }))}
        />
      </section>

      <section className="panel">
        <h2>All owner delegations</h2>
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

      <section className="panel panel-form">
        <h2>CFO deputy</h2>
        <p className="hint">
          The one named deputy (<code>DEPUTY_CFO_NAME</code> in <code>src/lib/roles.ts</code>) may then act anywhere
          the CFO can — CFO Decision, mandate creation and suspend/reactivate — exactly like the CFO themselves.
        </p>
        <CfoDeputyForm />
      </section>

      <section className="panel">
        <h2>Deputy activation history</h2>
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
                    <td>{!a.revokedAt && <CfoDeputyRevokeAction activationId={a.id} />}</td>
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
