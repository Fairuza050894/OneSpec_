import Fastify, { FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import sensible from '@fastify/sensible';
import websocket from '@fastify/websocket';
import { reaRoutes } from './routes/reaRoutes';
import { workspaceRoutes } from './routes/workspaceRoutes';
import { discoveryRoutes } from './routes/discoveryRoutes';
import { isAllowedOrigin } from '../lib/serverSecurity';
import { createTraceContext, observability } from '../lib/observability';
import { extractCookieValue } from '../lib/platformJwt';
import { getEnterprisePlatformService } from '../services/platform/enterprisePlatformService';
import fs from 'node:fs';

export async function createApp(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: process.env.NODE_ENV === 'production' ? 'warn' : 'info',
    },
  });

  const allowedCorsOrigins = process.env.ONESPEC_CORS_ORIGINS
    ? process.env.ONESPEC_CORS_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean)
    : ['http://localhost:3000', 'http://127.0.0.1:3000'];

  await app.register(cors, {
    origin: allowedCorsOrigins,
    credentials: true,
  });

  await app.register(sensible);
  await app.register(websocket);

  app.addHook('onRequest', async (request, reply) => {
    const headerBag = new Headers();
    for (const [key, value] of Object.entries(request.headers)) {
      if (typeof value === 'string') headerBag.set(key, value);
    }
    const trace = createTraceContext(headerBag);
    (request as unknown as { onespecTrace: ReturnType<typeof createTraceContext>; onespecStartMs: number }).onespecTrace = trace;
    (request as unknown as { onespecStartMs: number }).onespecStartMs = performance.now();
    reply.header('x-request-id', trace.requestId);
    reply.header('traceparent', trace.traceparent);
  });

  app.addHook('onResponse', async (request, reply) => {
    const startMs = (request as unknown as { onespecStartMs?: number }).onespecStartMs ?? performance.now();
    const route = request.routeOptions?.url || request.url.split('?')[0];
    observability.recordHttpRequest(request.method, route, reply.statusCode, performance.now() - startMs);
  });

  app.addHook('preHandler', async (request, reply) => {
    if (process.env.ONESPEC_REQUIRE_PLATFORM_AUTH !== 'true') return;
    const pathname = request.url.split('?')[0];
    if (pathname === '/health' || pathname === '/health/ready' || pathname === '/metrics' || pathname === '/') return;
    const authHeader = request.headers.authorization || '';
    const cookieToken = extractCookieValue(String(request.headers.cookie || ''), 'onespec_session') || '';
    const credential = authHeader || cookieToken;
    if (!credential) {
      return reply.status(401).send({ success: false, error: 'AUTH_REQUIRED: Platform JWT required.' });
    }
    const result = getEnterprisePlatformService().verifyJwtOrApiKey(credential);
    if (!result.ok) return reply.status(result.status).send({ success: false, error: result.error });
    const claimedOrg = request.headers['x-onespec-org-id'];
    if (typeof claimedOrg === 'string' && claimedOrg && claimedOrg !== result.context.orgId) {
      return reply.status(403).send({ success: false, error: 'FORBIDDEN_CROSS_TENANT: Tenant boundary violation.' });
    }
  });

  // Root Index Handler
  app.get('/', async () => ({
    status: 'ONLINE',
    service: 'OneSpec SDLC Workbench API',
    version: '1.0.0',
    uiWorkbenchUrl: 'http://localhost:3000',
    endpoints: {
      health: '/health',
      workspaces: '/api/workspaces',
      reaStatus: '/api/rea/status',
      discovery: '/api/discovery',
      blindCrawl: '/api/discovery/blind-crawl',
      liveRunner: '/api/discovery/execute-live',
      webSocketTelemetry: 'ws://127.0.0.1:8080/ws/runner-stream',
    },
    isoStandards: [
      'ISO/IEC/IEEE 29148:2018 (StRS / SyRS)',
      'ISO/IEC 19510:2013 (BPMN 2.0)',
      'ISO/IEC/IEEE 29119-3:2022 & ISO 29119-4:2021 (RTM)',
    ],
    timestamp: new Date().toISOString(),
  }));

  // Health and System Info
  app.get('/health', async () => ({
    status: 'HEALTHY',
    service: 'OneSpec SDLC Workbench API',
    isoStandards: [
      'ISO/IEC/IEEE 29148:2018 (StRS / SyRS)',
      'ISO/IEC 19510:2013 (BPMN 2.0)',
      'ISO/IEC/IEEE 29119-3:2022 (RTM)',
    ],
    timestamp: new Date().toISOString(),
  }));

  app.get('/metrics', async (_request, reply) => {
    return reply.header('Content-Type', 'text/plain; version=0.0.4; charset=utf-8').send(observability.renderPrometheus());
  });

  app.get('/health/ready', async (_request, reply) => {
    try {
      fs.accessSync(process.cwd(), fs.constants.W_OK);
      const summary = getEnterprisePlatformService().getPlatformHealthSummary();
      observability.setGauge('onespec_platform_organizations', summary.organizationsCount);
      observability.setGauge('onespec_platform_jobs_queued', summary.queuedJobs);
      return reply.send({ status: 'READY', checks: { filesystemWritable: true, platformDatabase: 'OK' }, platform: summary, timestamp: new Date().toISOString() });
    } catch (err) {
      return reply.status(503).send({ status: 'NOT_READY', error: err instanceof Error ? err.message : String(err), timestamp: new Date().toISOString() });
    }
  });

  // API Routes
  await app.register(reaRoutes, { prefix: '/api/rea' });
  await app.register(workspaceRoutes, { prefix: '/api/workspaces' });
  await app.register(discoveryRoutes, { prefix: '/api/discovery' });

  // WebSocket Live Telemetry Runner Stream (Step 7 Parity & CSWSH Defense)
  app.register(async (streamApp) => {
    streamApp.get('/ws/runner-stream', { websocket: true }, (socket, req) => {
      const origin = req.headers.origin;
      if (origin && !isAllowedOrigin(origin)) {
        socket.close(1008, 'Policy Violation: Unauthorized WebSocket Origin');
        return;
      }

      socket.send(
        JSON.stringify({
          type: 'STREAM_CONNECTED',
          channel: 'live-bottleneck-telemetry',
          timestamp: new Date().toISOString(),
        })
      );

      socket.on('message', (message: string) => {
        try {
          const payload = JSON.parse(message.toString());
          if (payload.action === 'PING') {
            socket.send(JSON.stringify({ type: 'PONG', timestamp: new Date().toISOString() }));
          }
        } catch {
          // Ignore malformed client message
        }
      });
    });
  });

  return app;
}

export async function bootstrap() {
  const app = await createApp();
  const port = Number(process.env.FASTIFY_PORT || 8080);
  const host = process.env.FASTIFY_HOST || '127.0.0.1';

  try {
    const address = await app.listen({ port, host });
    app.log.info(`OneSpec SDLC Backend listening at ${address}`);
    return app;
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

// Auto-run if executed directly
if (require.main === module || process.argv[1]?.includes('index.ts')) {
  bootstrap();
}
