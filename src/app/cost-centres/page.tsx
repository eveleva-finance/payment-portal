import { prisma } from '@/lib/db';
import { formatDateTime } from '@/lib/labels';
import CostCentreCreateModal from '@/components/CostCentreCreateModal';
import CostCentreOwnerAction from '@/components/CostCentreOwnerAction';
import { requireRole } from '@/lib/auth';
import { canManageCostCentres } from '@/lib/permissions';
import { SUGGESTED_COST_CENTRES } from '@/lib/costCentres';

export const dynamic = 'force-dynamic';

export default async function CostCentresPage() {
  const me = await requireRole('SUPER_ADMIN');
  const [costCentres, ownerAccounts] = await Promise.all([
    prisma.costCentre.findMany({ orderBy: { name: 'asc' } }),
    prisma.user.findMany({
      where: { role: 'BUDGET_OWNER', active: true },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, passwordHash: true, lastLoginAt: true },
    }),
  ]);
  const budgetOwners = ownerAccounts.map((u) => ({ id: u.id, name: u.name })); // only these go to the browser
  const ownerNames = new Set(budgetOwners.map((u) => u.name.toLowerCase()));
  // Owners who have accepted their invitation (chosen a password or signed
  // in) — the same test as "Active" vs "Invited" on /users.
  const joinedOwners = new Set(
    ownerAccounts.filter((u) => u.passwordHash || u.lastLoginAt).map((u) => u.name.toLowerCase())
  );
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
                {canManage && <th>Change or remove owner</th>}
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
                    <CostCentreStatus
                      active={cc.active}
                      owner={cc.ownerName}
                      hasAccount={!!cc.ownerName && ownerNames.has(cc.ownerName.toLowerCase())}
                      joined={!!cc.ownerName && joinedOwners.has(cc.ownerName.toLowerCase())}
                    />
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

// A department is Active only once its budget owner can actually approve:
// their account exists and they've accepted the invitation. Until then it
// shows Invited (the same colour as on /users) or No owner.
function CostCentreStatus({
  active,
  owner,
  hasAccount,
  joined,
}: {
  active: boolean;
  owner: string | null;
  hasAccount: boolean;
  joined: boolean;
}) {
  if (!active) return <span className="status-pill status-REJECTED">Inactive</span>;
  if (joined) return <span className="status-pill status-APPROVED">Active</span>;
  if (hasAccount) {
    return (
      <span className="status-pill status-OWNER_APPROVAL" title={`${owner} hasn't accepted the invitation yet`}>
        Invited
      </span>
    );
  }
  return <span className="status-pill status-EXTRACTING">No owner</span>;
}
