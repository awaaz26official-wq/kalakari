import { NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth';
import { isTidbConfigured } from '@/lib/tidb';

export const runtime = 'nodejs';

export async function GET() {
  const configured = isTidbConfigured();
  if (!configured) {
    return NextResponse.json({ configured: false, mode: 'demo', user: null });
  }
  const user = await getSessionUser();
  return NextResponse.json({ configured: true, mode: 'tidb', user });
}
