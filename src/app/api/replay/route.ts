import { NextResponse } from 'next/server';
import { listAvailableReplays } from '@/services/crawler/replayRecorder';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const replays = listAvailableReplays();
    return NextResponse.json({
      success: true,
      count: replays.length,
      replays,
    }, {
      headers: {
        'Cache-Control': 'no-store, must-revalidate',
      },
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Failed to list replays' }, { status: 500 });
  }
}
