import type { Metadata } from 'next';
import './globals.css';
import ConstellationBg from '@/components/ConstellationBg';

export const metadata: Metadata = {
  title: 'KALAKARI',
  description: 'Sign in to manage tickets and entry.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body suppressHydrationWarning>
        <ConstellationBg />
        <div className="app-shell">{children}</div>
      </body>
    </html>
  );
}
