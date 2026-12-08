import { requireRole } from '@/lib/auth';
import { listUsers } from '@/lib/users';
import { formatDateTime } from '@/lib/labels';
import { ROLE_LABELS, ROLE_DESCRIPTIONS } from '@/lib/userRoles';
import UserInviteModal from '@/components/UserInviteModal';
import UserToggleActiveAction from '@/components/UserToggleActiveAction';
import UserLoginLinkAction from '@/components/UserLoginLinkAction';
import UserEditRoleAction from '@/components/UserEditRoleAction';
import UserCancelInviteAction from '@/components/UserCancelInviteAction';
import { mailerStatus } from '@/lib/mailer';
import { prisma } from '@/lib/db';
import { SUGGESTED_COST_CENTRES } from '@/lib/costCentres';
import { sameName } from '@/lib/permissions';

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
    costCentres.filter((cc) => sameName(cc.ownerName, name)).map((cc) => cc.name);
  // The invite form's cost centre suggestions: the existing ones plus a few
  // common department names that don't exist yet (picking one creates it).
  const inviteCostCentres = [
    ...costCentres.map((cc) => ({ name: cc.name, ownerName: cc.ownerName, exists: true })),
    ...SUGGESTED_COST_CENTRES.filter((n) => !costCentres.some((cc) => cc.name.toLowerCase() === n.toLowerCase())).map(
      (name) => ({ name, ownerName: null, exists: false })
    ),
  ];
  const departments = costCentres.map((cc) => ({
    id: cc.id,
    name: cc.name,
    ownerName: cc.ownerName,
    ownerHasAccount: !!cc.ownerName && budgetOwnerNames.has(cc.ownerName.toLowerCase()),
  }));

  return (
    <>
      <h1>Users</h1>
      <p className="lead">
        Only a Super Admin can add a user and assign their one role. Invite → they get an email with a link to
        choose their password (status <strong>Invited</strong>) → once they do, they sign in with email and password
        (status <strong>Active</strong>). Nobody else can sign up.
      </p>

      {/* Only a problem is shown — when email works, there's nothing to say. */}
      {!mail.ok && <div className="notice notice-warn">Email delivery: {mail.text}</div>}

      <section className="panel sticky-list">
        <div className="panel-head">
          <h2>All users</h2>
          <UserInviteModal costCentres={inviteCostCentres} />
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
                <th>Status</th>
                <th>Last sign-in</th>
                <th>Invited</th>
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
                          No department yet — use Edit role
                        </div>
                      ))}
                  </td>
                  <td>
                    {!u.active ? (
                      <span className="status-pill status-REJECTED">Deactivated</span>
                    ) : u.passwordHash || u.lastLoginAt ? (
                      <span className="status-pill status-APPROVED">Active</span>
                    ) : (
                      <span className="status-pill status-OWNER_APPROVAL" title="Hasn't chosen a password yet">
                        Invited
                      </span>
                    )}
                  </td>
                  <td className="muted">{u.lastLoginAt ? formatDateTime(u.lastLoginAt) : 'Never'}</td>
                  <td className="muted">
                    {formatDateTime(u.createdAt)}
                    <div className="hint">{u.invitedBy ? `by ${u.invitedBy}` : 'signed up themselves'}</div>
                  </td>
                  <td>
                    {u.id !== me.id && (
                      <div className="row-actions">
                        <UserEditRoleAction userId={u.id} userName={u.name} currentRole={u.role} departments={departments} />
                        {u.active && (
                          <UserLoginLinkAction
                            userId={u.id}
                            invite={!u.passwordHash && !u.lastLoginAt}
                            label={
                              u.passwordHash
                                ? 'Send password reset link'
                                : u.lastLoginAt
                                  ? 'Send set-password link'
                                  : 'Resend invitation email'
                            }
                          />
                        )}
                        {u.active && !u.passwordHash && !u.lastLoginAt ? (
                          <UserCancelInviteAction userId={u.id} userName={u.name} />
                        ) : (
                          <UserToggleActiveAction userId={u.id} active={u.active} />
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

    </>
  );
}
