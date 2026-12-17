import { NextRequest, NextResponse } from 'next/server';
import { getEnterprisePlatformService } from '@/services/platform/enterprisePlatformService';
import { sendNotification, type NotificationChannel, type NotificationSeverity } from '@/services/platform/notificationService';
import { getRequestAuth } from '@/lib/requestAuth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = getRequestAuth(req, { requiredPermission: 'READ_ARTIFACTS' });
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  return NextResponse.json({
    success: true,
    channels: ['WEBHOOK', 'SLACK', 'DISCORD', 'TEAMS'],
    signing: 'HMAC-SHA256 header X-OneSpec-Signature using tenant AES-256-GCM secret store value',
    ssrfProtection: 'Enabled; private/loopback hosts require ONESPEC_ALLOWED_TARGET_HOSTS allowlist',
  });
}

export async function POST(req: NextRequest) {
  const auth = getRequestAuth(req, { requiredPermission: 'MANAGE_SECRETS' });
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  let body: Record<string, unknown>;
  try { body = (await req.json()) as Record<string, unknown>; } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON body.' }, { status: 400 });
  }
  try {
    const result = await sendNotification({
      channel: String(body.channel || '') as NotificationChannel,
      endpointUrl: String(body.endpointUrl || ''),
      orgId: auth.context.orgId,
      title: String(body.title || ''),
      body: String(body.body || ''),
      severity: String(body.severity || 'INFO') as NotificationSeverity,
      secretName: typeof body.secretName === 'string' && body.secretName ? body.secretName : undefined,
    }, { platform: getEnterprisePlatformService() });
    return NextResponse.json({ success: result.status === 'DELIVERED', result }, { status: result.status === 'DELIVERED' ? 200 : 502 });
  } catch (err) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : String(err) }, { status: 400 });
  }
}
