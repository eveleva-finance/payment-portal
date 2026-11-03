import { redirect } from 'next/navigation';
import { getCurrentUser, openRequesterSignupEnabled } from '@/lib/auth';
import LoginForm from '@/components/LoginForm';
import LoginTabs from '@/components/LoginTabs';

export default async function LoginPage() {
  const user = await getCurrentUser();
  if (user) redirect('/');

  return (
    <div style={{ maxWidth: 420, margin: '96px auto' }}>
      <h1>Payment Request Portal</h1>
      {openRequesterSignupEnabled() ? (
        <LoginTabs />
      ) : (
        <>
          <p className="lead">Sign in with your email and password.</p>
          <section className="panel panel-form">
            <LoginForm />
          </section>
        </>
      )}
    </div>
  );
}
