import { prisma } from '@/lib/db';
import { formatDateTime } from '@/lib/labels';
import CostCentreCreateModal from '@/components/CostCentreCreateModal';
import CostCentreOwnerAction from '@/components/CostCentreOwnerAction';
import { requireUser } from '@/lib/auth';
import { canManageCostCentres } from '@/lib/permissions';
import { SUGGESTED_COST_CENTRES } from '@/lib/costCentres';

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
  const canManage = canManageCostCentres(me);
  // Suggested names for "Add a department" — only those not added yet.
  const suggestions = SUGGESTED_COST_CENTRES.filter(
    (n) => !costCentres.some((cc) => cc.name.toLowerCase() === n.toLowerCase())
  );

  return (
    <>
      <h1>Cost Centres</h1>
      <p className="lead">
        Departments and their budget owners. Every request is coded to one of these, and its budget owner
        approves it first. A department whose owner has no active Budget Owner account skips that step and needs a
        CFO approval instead.
      </p>

      <section className="panel sticky-list">
        <div className="panel-head">
          <h2>All departments</h2>
          {canManage ? (
            <CostCentreCreateModal budgetOwners={budgetOwners} suggestions={suggestions} />
          ) : (
            <span className="hint">Only the Financial Controller, the CFO, the CEO or a Super Admin can add one.</span>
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
                {canManage && <th></th>}
              </tr>
            </thead>
            <tbody>
              {costCentres.map((cc) => (
                <tr key={cc.id}>
                  <td>{cc.name}</td>
                  <td>
                    {cc.ownerName ? (
                      <>
                        {cc.ownerName}
                        {!ownerNames.has(cc.ownerName.toLowerCase()) && (
                          <div className="hint" style={{ color: 'var(--amber)' }}>
                            No active Budget Owner account with this name — requests go to the CFO
                          </div>
                        )}
                      </>
                    ) : (
                      <>
                        <span className="muted">No budget owner</span>
                        <div className="hint" style={{ color: 'var(--amber)' }}>
                          Requests go to the CFO until an owner is set
                        </div>
                      </>
                    )}
                  </td>
                  <td>
                    <span className={`status-pill ${cc.active ? 'status-APPROVED' : 'status-REJECTED'}`}>
                      {cc.active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="muted">{formatDateTime(cc.createdAt)}</td>
                  {canManage && (
                    <td>
                      <CostCentreOwnerAction
                        costCentreId={cc.id}
                        costCentreName={cc.name}
                        currentOwnerName={cc.ownerName}
                        budgetOwners={budgetOwners}
                      />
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
