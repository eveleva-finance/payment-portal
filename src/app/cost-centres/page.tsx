import { prisma } from '@/lib/db';
import { formatDateTime } from '@/lib/labels';
import CostCentreCreateModal from '@/components/CostCentreCreateModal';
import { requireUser } from '@/lib/auth';
import { canManageCostCentres } from '@/lib/permissions';

export const dynamic = 'force-dynamic';

export default async function CostCentresPage() {
  const me = await requireUser();
  const [costCentres, budgetOwners] = await Promise.all([
    prisma.costCentre.findMany({ orderBy: { name: 'asc' } }),
    prisma.user.findMany({
      where: { role: 'BUDGET_OWNER', active: true },
      orderBy: { name: 'asc' },
      select: { id: true, name: true },
    }),
  ]);
  const ownerNames = new Set(budgetOwners.map((u) => u.name.toLowerCase()));

  return (
    <>
      <h1>Cost Centres</h1>
      <p className="lead">
        The budget-owner ↔ cost-centre mapping (§5). Every request is coded to one of these, and its budget owner
        approves it first. A department whose owner has no active Budget Owner account skips that step and needs a
        CFO approval instead.
      </p>

      <section className="panel">
        <div className="panel-head">
          <h2>All departments</h2>
          {canManageCostCentres(me) ? (
            <CostCentreCreateModal budgetOwners={budgetOwners} />
          ) : (
            <span className="hint">Only the Financial Controller, the CFO or the CEO can add one.</span>
          )}
        </div>
        {costCentres.length === 0 ? (
          <div className="empty-state">No departments yet — add one.</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Department</th>
                <th>Budget owner</th>
                <th>Status</th>
                <th>Added</th>
              </tr>
            </thead>
            <tbody>
              {costCentres.map((cc) => (
                <tr key={cc.id}>
                  <td>{cc.name}</td>
                  <td>
                    {cc.ownerName}
                    {!ownerNames.has(cc.ownerName.toLowerCase()) && (
                      <div className="hint" style={{ color: 'var(--amber)' }}>
                        No active Budget Owner account with this name — requests go to the CFO
                      </div>
                    )}
                  </td>
                  <td>
                    <span className={`status-pill ${cc.active ? 'status-APPROVED' : 'status-REJECTED'}`}>
                      {cc.active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="muted">{formatDateTime(cc.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
