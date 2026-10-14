import { requireUser } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { ROLE_LABELS } from '@/lib/userRoles';
import ChangePasswordForm from '@/components/ChangePasswordForm';

export const dynamic = 'force-dynamic';

export default async function AccountPage() {
  const me = await requireUser();
  const user = await prisma.user.findUniqueOrThrow({ where: { id: me.id } });

  return (
    <>
      <h1>Account</h1>
      <p className="lead">Your own sign-in details — nobody else can change these for you.</p>

      <section className="panel">
        <h2>Profile</h2>
        <table>
          <tbody>
            <tr>
              <th>Name</th>
              <td>{user.name}</td>
            </tr>
            <tr>
              <th>Email</th>
              <td className="mono">{user.email}</td>
            </tr>
            <tr>
              <th>Role</th>
              <td>{ROLE_LABELS[user.role]}</td>
            </tr>
          </tbody>
        </table>
      </section>

      <section className="panel panel-form">
        <h2>{user.passwordHash ? 'Change password' : 'Set a password'}</h2>
        <p className="hint">
          {user.passwordHash
            ? 'Optional second way in, alongside the emailed login link.'
            : "You've only ever signed in via the emailed login link — set a password here for a quicker way in. The link still works either way."}
        </p>
        <ChangePasswordForm hasPassword={Boolean(user.passwordHash)} />
      </section>
    </>
  );
}
