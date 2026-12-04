import { supabaseEnv } from '@/lib/env';
import { LoginForm } from './LoginForm';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  if (!supabaseEnv()) {
    return (
      <div className="login">
        <div className="card">
          <h1>Not configured</h1>
          <p className="muted">Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY (see admin/.env.example), then restart.</p>
        </div>
      </div>
    );
  }
  return (
    <div className="login">
      <LoginForm initialError={error === 'not_admin' ? 'This account does not have admin access.' : undefined} />
    </div>
  );
}
