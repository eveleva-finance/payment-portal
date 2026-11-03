import { requireRole } from '@/lib/auth';
import { listUsers } from '@/lib/users';
import { formatDateTime } from '@/lib/labels';
import { ROLE_LABELS, ROLE_DESCRIPTIONS } from '@/lib/userRoles';
import UserInviteModal from '@/components/UserInviteModal';
import UserToggleActiveAction from '@/components/UserToggleActiveAction';
import UserLoginLinkAction from '@/components/UserLoginLinkAction';
import { mailerStatus } from '@/lib/mailer';
import { prisma } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function UsersPage() {
  const me = await requireRole('SUPER_ADMIN');
  const [users, costCentres] = await Promise.all([
    listUsers(),
    prisma.costCentre.findMany({ where: { active: true }, orderBy: { name: 'asc' } }),
  ]);
  const mail = mailerStatus();
  const budgetOwnerNames = new Set(
    users.filter((u) => u.role === 'BUDGET_OWNER' && u.active).map((u) => u.name.toLowerCase())
  );
  const departmentsOf = (name: string) =>
    costCentres.filter((cc) => cc.ownerName.toLowerCase() === name.toLowerCase()).map((cc) => cc.name);

  return (
    <>
      <h1>Users</h1>
      <p className="lead">
        Only a Super Admin can add a user and assign their one role. Invite → they get an email with a link to
        choose their password (status <strong>Invited</strong>) → once they do, they sign in with email and password
        (status <strong>Active</strong>). Nobody else can sign up.
      </p>

      <div className={`notice ${mail.ok ? 'notice-good' : 'notice-warn'}`}>Email delivery: {mail.text}</div>

      <section className="panel">
        <div className="panel-head">
          <h2>All users</h2>
          <UserInviteModal
            departments={costCentres.map((cc) => ({
              id: cc.id,
              name: cc.name,
              ownerName: cc.ownerName,
              ownerHasAccount: budgetOwnerNames.has(cc.ownerName.toLowerCase()),
            }))}
          />
        </div>
        {users.length === 0 ? (
          <div className="empty-state">No users yet — invite one.</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Invited by</th>
                <th>Added</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td>
                    {u.name}
                    {u.id === me.id && <span className="hint ml-sm">(you)</span>}
                  </td>
                  <td className="mono">{u.email}</td>
                  <td title={ROLE_DESCRIPTIONS[u.role]}>
                    {ROLE_LABELS[u.role]}
                    {u.role === 'BUDGET_OWNER' &&
                      (departmentsOf(u.name).length ? (
                        <div className="hint">Owns: {departmentsOf(u.name).join(', ')}</div>
                      ) : (
                        <div className="hint" style={{ color: 'var(--amber)' }}>
                          No department yet — assign one at Cost Centres
                        </div>
                      ))}
                  </td>
                  <td className="muted">{u.invitedBy ?? '—'}</td>
                  <td className="muted">{formatDateTime(u.createdAt)}</td>
                  <td>
                    {!u.active ? (
                      <span className="status-pill status-REJECTED">Deactivated</span>
                    ) : u.passwordHash ? (
                      <span className="status-pill status-APPROVED">Active</span>
                    ) : (
                      <span className="status-pill status-OWNER_APPROVAL" title="Hasn't chosen a password yet">
                        Invited
                      </span>
                    )}
                  </td>
                  <td>
                    {u.id !== me.id && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {u.active && <UserLoginLinkAction userId={u.id} invited={!u.passwordHash} />}
                        <UserToggleActiveAction userId={u.id} active={u.active} />
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="panel">
        <h2>What each role can do</h2>
        <table>
          <thead>
            <tr>
              <th>Role</th>
              <th>Can do</th>
            </tr>
          </thead>
          <tbody>
            {(Object.keys(ROLE_LABELS) as Array<keyof typeof ROLE_LABELS>).map((role) => (
              <tr key={role}>
                <th>{ROLE_LABELS[role]}</th>
                <td>{ROLE_DESCRIPTIONS[role]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
