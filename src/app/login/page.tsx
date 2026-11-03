import { redirect } from 'next/navigation';
import { getCurrentUser, openRequesterSignupEnabled } from '@/lib/auth';
import LoginForm from '@/components/LoginForm';
import RequesterQuickSignIn from '@/components/RequesterQuickSignIn';

export default async function LoginPage() {
  const user = await getCurrentUser();
  if (user) redirect('/');

  return (
    <div style={{ maxWidth: 420, margin: '96px auto' }}>
      <h1>Payment Request Portal</h1>
      <p className="lead">Sign in with your email and password.</p>
      <section className="panel panel-form">
        <LoginForm />
      </section>
      {openRequesterSignupEnabled() && (
        <section className="panel panel-form">
          <h2>Just submitting an invoice?</h2>
          <p className="hint">
            Continue with your email — no invitation or password needed. You&apos;ll be signed in as a Requester: you can
            upload invoices and follow their status. (Test mode — anyone can use this.)
          </p>
          <RequesterQuickSignIn />
        </section>
      )}
    </div>
  );
}
