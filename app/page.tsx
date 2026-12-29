'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { Role } from '@/lib/store';

export default function LandingPage() {
  const router = useRouter();

  useEffect(() => {
    fetch('/api/auth/me')
      .then((res) => res.json())
      .then((data: { configured?: boolean; user?: { role?: Role } | null }) => {
        if (data.configured && data.user?.role) {
          router.replace(`/${data.user.role}`);
        }
      })
      .catch(() => {
        /* stay on the landing page */
      });
  }, [router]);

  return (
    <main className="login-page">
      <section className="login-card" aria-label="Choose login">
        <h1 className="brand-title">KALAKARI</h1>
        <p className="brand-subtitle">Choose where you want to sign in.</p>

        <div className="role-grid">
          <Link href="/admin/login" className="role-card">
            <span className="role-card-title">Admin</span>
            <span className="role-card-desc">
              Events, bookings, payments &amp; ticket generation
            </span>
          </Link>
          <Link href="/scanner/login" className="role-card">
            <span className="role-card-title">Scanner</span>
            <span className="role-card-desc">Verify tickets at the gate</span>
          </Link>
        </div>

        <p className="demo-hint" style={{ marginTop: 18, marginBottom: 0 }}>
          Just here to book? <Link href="/events">Browse upcoming events</Link>
        </p>
      </section>
    </main>
  );
}
