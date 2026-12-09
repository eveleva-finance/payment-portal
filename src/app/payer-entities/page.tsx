import { prisma } from '@/lib/db';
import { requireRole } from '@/lib/auth';
import Link from 'next/link';
import { canManagePayerEntities, PAYER_ENTITY_VIEW_ROLES } from '@/lib/permissions';
import PayerEntityModal from '@/components/PayerEntityModal';
import { taxIdLabel } from '@/lib/payerEntities';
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
        The Provectus legal entities that pay requests. Each request shows which one pays it: recognized on the
        invoice by the entity&apos;s tax ID or by its name on the bill-to line, and changeable by the Financial
        Controller and the Payment Officer.
      </p>

      <section className="panel sticky-list">
        <div className="panel-head">
          <h2>All payer entities</h2>
          {canManage ? (
            <PayerEntityModal />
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
                <th>Country</th>
                <th>Tax ID</th>
                <th>Currency</th>
                <th>Status</th>
                <th>Requests</th>
                {canManage && <th></th>}
              </tr>
            </thead>
            <tbody>
              {entities.map((e) => (
                <tr key={e.id} className={e.active ? undefined : 'muted'}>
                  <td>
                    {e.name}
                    {e.legalName && e.legalName !== e.name && <div className="hint">{e.legalName}</div>}
                  </td>
                  <td>{e.country ?? <span className="muted">—</span>}</td>
                  <td>
                    {e.taxId ? (
                      <>
                        <span className="hint">{taxIdLabel(e)} </span>
                        <span className="mono">{e.taxId}</span>
                      </>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td className="mono">{e.currency ?? <span className="muted">—</span>}</td>
                  <td>
                    <span className={`status-pill ${e.active ? 'status-APPROVED' : 'status-EXTRACTING'}`}>
                      {e.active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td>
                    {e._count.requests ? (
                      <Link href={`/?status=all&payerEntity=${e.id}`} title={`Requests paid by ${e.name}`}>
                        {e._count.requests}
                      </Link>
                    ) : (
                      <span className="muted">0</span>
                    )}
                  </td>
                  {canManage && (
                    <td>
                      <div className="row-actions">
                        <PayerEntityModal
                          entity={{
                            id: e.id,
                            name: e.name,
                            legalName: e.legalName ?? '',
                            country: e.country ?? '',
                            taxId: e.taxId ?? '',
                            currency: e.currency ?? '',
                            vatStatus: e.vatStatus ?? '',
                            aliases: e.aliases.join('\n'),
                            address: e.address ?? '',
                            bankAccounts: e.bankAccounts ?? '',
                            signatory: e.signatory ?? '',
                            code1c: e.code1c ?? '',
                            notes: e.notes ?? '',
                          }}
                        />
                        <PayerEntityActiveAction id={e.id} name={e.name} active={e.active} />
                      </div>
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
