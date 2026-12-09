import { prisma } from '@/lib/db';
import { requireRole } from '@/lib/auth';
import { formatDateTime } from '@/lib/labels';
import { canManagePayerEntities, PAYER_ENTITY_VIEW_ROLES } from '@/lib/permissions';
import PayerEntityCreateModal from '@/components/PayerEntityCreateModal';
import PayerEntityActiveAction from '@/components/PayerEntityActiveAction';

export const dynamic = 'force-dynamic';

// Provectus's legal entities that pay requests (src/lib/payerEntities.ts).
export default async function PayerEntitiesPage() {
  const me = await requireRole([...PAYER_ENTITY_VIEW_ROLES]);
  const entities = await prisma.payerEntity.findMany({
    orderBy: [{ active: 'desc' }, { name: 'asc' }],
    include: { _count: { select: { requests: true } } },
  });
  const canManage = canManagePayerEntities(me);

  return (
    <>
      <h1>Payer Entities</h1>
      <p className="lead">
        The Provectus legal entities that pay requests. Each request shows which one pays it: read from the
        invoice&apos;s bill-to line when the name is recognized, and changeable by the Financial Controller and the
        Payment Officer.
      </p>

      <section className="panel sticky-list">
        <div className="panel-head">
          <h2>All payer entities</h2>
          {canManage ? (
            <PayerEntityCreateModal />
          ) : (
            <span className="hint">Only the Financial Controller, the Payment Officer or a Super Admin can add one.</span>
          )}
        </div>
        {entities.length === 0 ? (
          <div className="empty-state">No payer entities yet — add one.</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Payer entity</th>
                <th>Status</th>
                <th>Requests</th>
                <th>Added</th>
                {canManage && <th>Activate or deactivate</th>}
              </tr>
            </thead>
            <tbody>
              {entities.map((e) => (
                <tr key={e.id} className={e.active ? undefined : 'muted'}>
                  <td>{e.name}</td>
                  <td>
                    <span className={`status-pill ${e.active ? 'status-APPROVED' : 'status-EXTRACTING'}`}>
                      {e.active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td>{e._count.requests}</td>
                  <td className="muted">{formatDateTime(e.createdAt)}</td>
                  {canManage && (
                    <td>
                      <PayerEntityActiveAction id={e.id} name={e.name} active={e.active} />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
