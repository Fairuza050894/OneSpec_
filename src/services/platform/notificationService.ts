import crypto from 'node:crypto';
import { validateUrlForSsrf } from '@/lib/serverSecurity';
import type { EnterprisePlatformService } from './enterprisePlatformService';

export type NotificationChannel = 'WEBHOOK' | 'SLACK' | 'DISCORD' | 'TEAMS';
export type NotificationSeverity = 'INFO' | 'WARNING' | 'CRITICAL';

export interface NotificationInput {
  channel: NotificationChannel;
  endpointUrl: string;
  orgId: string;
  title: string;
  body: string;
  severity: NotificationSeverity;
  secretName?: string;
}

export interface NotificationResult {
  status: 'DELIVERED' | 'FAILED';
  channel: NotificationChannel;
  httpStatus: number | null;
  durationMs: number;
  signed: boolean;
  provenance: 'EXTERNAL_HTTP_DELIVERY';
  error?: string;
}

type FetchLike = (input: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{ ok: boolean; status: number }>;

function buildPayload(input: NotificationInput): Record<string, unknown> {
  const text = `[${input.severity}] ${input.title}\n${input.body}`;
  if (input.channel === 'SLACK') return { text };
  if (input.channel === 'DISCORD') return { content: text };
  if (input.channel === 'TEAMS') {
    return {
      '@type': 'MessageCard',
      '@context': 'https://schema.org/extensions',
      summary: input.title,
      title: input.title,
      text: input.body,
      sections: [{ facts: [{ name: 'Severity', value: input.severity }, { name: 'Organization', value: input.orgId }] }],
    };
  }
  return { event: 'onespec.notification', orgId: input.orgId, title: input.title, body: input.body, severity: input.severity };
}

export async function sendNotification(
  input: NotificationInput,
  options: { platform?: EnterprisePlatformService; fetchFn?: FetchLike; timeoutMs?: number; allowedHosts?: string[] } = {}
): Promise<NotificationResult> {
  if (!input.title.trim() || !input.body.trim()) throw new Error('Notification title and body are required.');
  if (!['WEBHOOK', 'SLACK', 'DISCORD', 'TEAMS'].includes(input.channel)) throw new Error(`Unsupported notification channel: ${String(input.channel)}`);
  if (!['INFO', 'WARNING', 'CRITICAL'].includes(input.severity)) throw new Error(`Unsupported notification severity: ${String(input.severity)}`);
  const ssrf = validateUrlForSsrf(input.endpointUrl, options.allowedHosts || []);
  if (!ssrf.isValid) throw new Error(ssrf.error || 'Notification endpoint rejected by SSRF policy.');
  const payload = buildPayload(input);
  const body = JSON.stringify(payload);
  const headers: Record<string, string> = { 'Content-Type': 'application/json', 'User-Agent': 'OneSpec-SDLC-Studio/1.0' };
  let signed = false;
  if (input.secretName) {
    if (!options.platform) throw new Error('Platform secret store is required when secretName is provided.');
    if (!/^[A-Za-z0-9._:/-]{1,128}$/.test(input.secretName)) throw new Error('Invalid secretName.');
    const secret = options.platform.decryptSecret(input.orgId, input.secretName);
    if (secret === null) throw new Error('Notification signing secret not found in tenant scope.');
    const signature = crypto.createHmac('sha256', secret).update(body).digest('hex');
    headers['X-OneSpec-Signature'] = `sha256=${signature}`;
    signed = true;
  }
  const start = Date.now();
  const fetchFn = (options.fetchFn || (fetch as unknown as FetchLike));
  try {
    const response = await fetchFn(input.endpointUrl, {
      method: 'POST',
      headers,
      body,
      signal: options.timeoutMs ? AbortSignal.timeout(options.timeoutMs) : AbortSignal.timeout(10000),
    });
    return {
      status: response.ok ? 'DELIVERED' : 'FAILED',
      channel: input.channel,
      httpStatus: response.status,
      durationMs: Date.now() - start,
      signed,
      provenance: 'EXTERNAL_HTTP_DELIVERY',
      ...(response.ok ? {} : { error: `Notification endpoint returned HTTP ${response.status}.` }),
    };
  } catch (err) {
    return {
      status: 'FAILED',
      channel: input.channel,
      httpStatus: null,
      durationMs: Date.now() - start,
      signed,
      provenance: 'EXTERNAL_HTTP_DELIVERY',
      error: err instanceof Error ? err.message.slice(0, 240) : 'Notification delivery failed.',
    };
  }
}
