'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { clearDemoUser } from '@/lib/store';

export interface TopBarLink {
  href: string;
  label: string;
}

interface TopBarProps {
  title: string;
  links?: TopBarLink[];
}

export default function TopBar({ title, links = [] }: TopBarProps) {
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
        {links.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            className={`nav-pill ${pathname === link.href ? 'active' : ''}`}
          >
            {link.label}
          </Link>
        ))}
        <button type="button" className="btn-outline" onClick={handleSignOut}>
          Sign out
        </button>
      </div>
    </header>
  );
}
