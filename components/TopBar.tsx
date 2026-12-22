'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { clearDemoUser } from '@/lib/store';

interface TopBarProps {
  title: string;
}

export default function TopBar({ title }: TopBarProps) {
  const pathname = usePathname();
  const router = useRouter();

  const handleSignOut = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore logout network errors in demo mode
    }
    clearDemoUser();
    router.push('/');
    router.refresh();
  };

  return (
    <header className="topbar">
      <h1 className="topbar-title">{title}</h1>
      <div className="topbar-actions">
        <Link href="/admin" className={`nav-pill ${pathname === '/admin' ? 'active' : ''}`}>
          Admin
        </Link>
        <Link href="/focal" className={`nav-pill ${pathname === '/focal' ? 'active' : ''}`}>
          Focal
        </Link>
        <Link href="/scanner" className={`nav-pill ${pathname === '/scanner' ? 'active' : ''}`}>
          Scanner
        </Link>
        <button type="button" className="btn-outline" onClick={handleSignOut}>
          Sign out
        </button>
      </div>
    </header>
  );
}
