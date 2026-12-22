'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { setDemoUser, type Role } from '@/lib/store';

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [fullName, setFullName] = useState('');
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
      const endpoint = mode === 'signup' ? '/api/auth/signup' : '/api/auth/login';
      const payload =
        mode === 'signup'
          ? { full_name: fullName.trim(), email: email.trim(), password }
          : { email: email.trim(), password };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = (await res.json()) as {
        mode?: 'tidb' | 'demo';
        user?: { email: string; role: Role };
        error?: string;
      };

      if (!res.ok) {
        setError(data.error || 'Authentication failed.');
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
      setError(err instanceof Error ? err.message : 'Unable to connect.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="login-page">
      <section className="login-card" aria-label="Authentication">
        <h1 className="brand-title">KALAKARI</h1>
        <p className="brand-subtitle">Sign in to manage tickets and entry.</p>

        <div className="auth-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signin'}
            className={`auth-tab ${mode === 'signin' ? 'active' : ''}`}
            onClick={() => {
              setMode('signin');
              setError('');
            }}
          >
            Sign in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            className={`auth-tab ${mode === 'signup' ? 'active' : ''}`}
            onClick={() => {
              setMode('signup');
              setError('');
            }}
          >
            Create account
          </button>
        </div>

        <form className="form-stack" onSubmit={handleSubmit}>
          {mode === 'signup' && (
            <input
              className="field-input"
              type="text"
              placeholder="Full name"
              autoComplete="name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          )}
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
            placeholder={mode === 'signup' ? 'Password (min 6 characters)' : 'Password'}
            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <button type="submit" className="btn-primary" disabled={loading}>
            {loading
              ? mode === 'signup'
                ? 'Creating account...'
                : 'Signing in...'
              : mode === 'signup'
                ? 'Create account'
                : 'Sign in'}
          </button>
        </form>

        {error && <div className="feedback error">{error}</div>}

        {dbConfigured === true && mode === 'signup' && (
          <p className="demo-hint">
            First account registered becomes <strong>Admin</strong>; new accounts start as{' '}
            <strong>Scanner</strong> and can be updated in <code>/admin</code>.
          </p>
        )}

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
