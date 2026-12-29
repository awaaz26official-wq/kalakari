import { NextResponse } from 'next/server';
import { getTidbPool, isTidbConfigured } from '@/lib/tidb';

export const runtime = 'nodejs';

export async function GET() {
  if (!isTidbConfigured()) {
    return NextResponse.json({ ok: true, mode: 'demo', database: 'localStorage' });
  }

  try {
    const pool = getTidbPool();
    await pool.query('SELECT 1 AS ok');
    return NextResponse.json({ ok: true, mode: 'tidb' });
  } catch (err) {
    return NextResponse.json(
      { ok: false, mode: 'tidb', error: err instanceof Error ? err.message : 'Connection failed' },
      { status: 500 }
    );
  }
}
