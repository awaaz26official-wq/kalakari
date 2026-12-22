'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { setDemoUser, type Role } from '@/lib/store';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [dbConfigured, setDbConfigured] = useState<boolean | null>(null);

  useEffect(() => {
    fetch('/api/auth/me')
      .then((res) => res.json())
      .then((data: { configured?: boolean; user?: { role?: Role } | null }) => {
        setDbConfigured(Boolean(data.configured));
        if (data.configured && data.user?.role) {
          router.replace(`/${data.user.role}`);
        }
      })
      .catch(() => {
        setDbConfigured(false);
      });
  }, [router]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });

      const data = (await res.json()) as {
        mode?: 'tidb' | 'demo';
        user?: { email: string; role: Role };
        error?: string;
      };

      if (!res.ok) {
        setError(data.error || 'Invalid email or password.');
        return;
      }

      if (data.mode === 'demo') {
        setDemoUser(email.trim(), 'admin');
        router.push('/admin');
        return;
      }

      const role = data.user?.role || 'scanner';
      router.push(`/${role}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="login-page">
      <section className="login-card" aria-label="Sign in">
        <h1 className="brand-title">KALAKARI</h1>
        <p className="brand-subtitle">Sign in to manage tickets and entry.</p>

        <form className="form-stack" onSubmit={handleSubmit}>
          <input
            className="field-input"
            type="email"
            placeholder="Email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <input
            className="field-input"
            type="password"
            placeholder="Password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <button type="submit" className="btn-primary" disabled={loading}>
            {loading ? 'Signing in...' : 'Sign in'}
          </button>
        </form>

        {error && <div className="feedback error">{error}</div>}

        {dbConfigured === false && (
          <p className="demo-hint">
            Demo mode active — add your TiDB credentials in <code>.env.local</code> to connect your
            live database.
          </p>
        )}
      </section>
    </main>
  );
}
