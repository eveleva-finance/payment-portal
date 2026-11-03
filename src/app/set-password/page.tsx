import Link from 'next/link';
import { getCurrentUser, findPasswordLink, AuthInputError, type PasswordLink } from '@/lib/auth';
import { ROLE_LABELS } from '@/lib/userRoles';
import SetPasswordForm from '@/components/SetPasswordForm';

export const dynamic = 'force-dynamic';

// Where both the invitation email and "Forgot password?" land. Opening it
// only shows the form — the link is used up when the password is saved.
export default async function SetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  const current = await getCurrentUser();

  let link: PasswordLink | null = null;
  let problem: string | null = null;
  if (!token) {
    problem = 'This link is incomplete — open it again from the email.';
  } else {
    try {
      link = await findPasswordLink(token);
    } catch (err) {
      if (!(err instanceof AuthInputError)) throw err;
      problem = err.message;
    }
  }

  const isInvite = link?.purpose === 'INVITE';

  return (
    <div style={{ maxWidth: 460, margin: '96px auto' }}>
      <h1>{link ? (isInvite ? `Welcome, ${link.user.name}` : 'Choose a new password') : 'Payment Request Portal'}</h1>
      {link && (
        <p className="lead">
          {isInvite
            ? 'You’ve been invited to the Payment Request Portal. Choose a password to accept the invitation — from then on you sign in with your email and this password.'
            : 'Choose a new password for your account.'}
        </p>
      )}
      <section className="panel panel-form">
        {problem || !link ? (
          <>
            <div className="error-banner">{problem}</div>
            <p className="hint">
              Get a fresh link from <Link href="/forgot-password">Forgot password?</Link> — or ask your Super Admin,
              who can send a new one from the Users page.
            </p>
          </>
        ) : (
          <>
            <table style={{ marginBottom: 16 }}>
              <tbody>
                <tr>
                  <th>Name</th>
                  <td>{link.user.name}</td>
                </tr>
                <tr>
                  <th>Email</th>
                  <td className="mono">{link.user.email}</td>
                </tr>
                <tr>
                  <th>Role</th>
                  <td>{ROLE_LABELS[link.user.role]}</td>
                </tr>
              </tbody>
            </table>
            {current && current.id !== link.user.id && (
              <div className="notice notice-warn">
                This browser is signed in as <strong>{current.name}</strong>. Saving the password will sign you in
                as {link.user.name} instead.
              </div>
            )}
            <SetPasswordForm token={token!} submitLabel={isInvite ? 'Accept invitation' : 'Save new password'} />
          </>
        )}
      </section>
    </div>
  );
}
