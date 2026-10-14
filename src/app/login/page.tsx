import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import LoginForm from '@/components/LoginForm';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await getCurrentUser();
  if (user) redirect('/');

  const { error } = await searchParams;

  return (
    <div style={{ maxWidth: 420, margin: '96px auto' }}>
      <h1>Payment Request Portal</h1>
      <p className="lead">Enter your email and we&apos;ll send you a one-time login link.</p>
      <section className="panel panel-form">
        <LoginForm initialError={error} />
      </section>
    </div>
  );
}
