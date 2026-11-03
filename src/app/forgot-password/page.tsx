import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import ForgotPasswordForm from '@/components/ForgotPasswordForm';

export default async function ForgotPasswordPage() {
  if (await getCurrentUser()) redirect('/account');

  return (
    <div style={{ maxWidth: 420, margin: '96px auto' }}>
      <h1>Forgot password</h1>
      <p className="lead">
        Enter your email and we&apos;ll send you a link to choose a new password. If you never accepted your
        invitation, we&apos;ll send the invitation again.
      </p>
      <section className="panel panel-form">
        <ForgotPasswordForm />
      </section>
    </div>
  );
}
