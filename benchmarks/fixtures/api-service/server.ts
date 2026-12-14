import http from 'node:http';
import { isDefectEnabled, type BenchmarkFixtureOptions, type StartedBenchmarkServer } from '../static-site/server';

const OPENAPI_SPEC = {
  openapi: '3.1.0',
  info: { title: 'Benchmark API Service', version: '1.0.0' },
  paths: {
    '/api/health': { get: { summary: 'Health check', responses: { '200': { description: 'OK' } } } },
    '/api/auth/login': {
      post: {
        summary: 'Authenticate user',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { type: 'object', properties: { email: { type: 'string' }, password: { type: 'string' } }, required: ['email', 'password'] },
            },
          },
        },
        responses: { '200': { description: 'Authenticated' }, '401': { description: 'Unauthorized' } },
      },
    },
    '/api/orders': {
      get: { summary: 'List orders', responses: { '200': { description: 'Orders list' } } },
      post: { summary: 'Create order', responses: { '201': { description: 'Created' } } },
    },
    '/api/admin/audit-logs': {
      get: { summary: 'Admin audit logs', responses: { '200': { description: 'Audit logs' }, '401': { description: 'Unauthorized' } } },
    },
    '/api/debug/crash': {
      get: { summary: 'Diagnostic endpoint', responses: { '200': { description: 'OK' }, '400': { description: 'Bad Request' } } },
    },
  },
};

export async function startApiServiceFixture(
  options?: BenchmarkFixtureOptions
): Promise<StartedBenchmarkServer> {
  const userEnumDefect = isDefectEnabled(options, 'DEF-05');
  const corsDefect = isDefectEnabled(options, 'DEF-06');
  const unauthDefect = isDefectEnabled(options, 'DEF-07');
  const traceDefect = isDefectEnabled(options, 'DEF-08');
  const cookieDefect = isDefectEnabled(options, 'DEF-09');
  const stackTraceDefect = isDefectEnabled(options, 'DEF-11');
  const noRateLimitDefect = isDefectEnabled(options, 'DEF-12');

  let requestCounter = 0;

  const server = http.createServer((req, res) => {
    requestCounter += 1;
    const origin = req.headers.origin;
    if (corsDefect && origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader(
      'Set-Cookie',
      cookieDefect ? 'session=bench_sid; Path=/' : 'session=bench_sid; Path=/; HttpOnly; SameSite=Strict'
    );

    if (req.method === 'TRACE') {
      if (traceDefect) {
        res.writeHead(200, { 'Content-Type': 'message/http' });
        res.end(`TRACE ${req.url || '/'} HTTP/1.1\r\n`);
      } else {
        res.writeHead(405, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Method Not Allowed' }));
      }
      return;
    }

    const url = new URL(req.url || '/', 'http://127.0.0.1');

    if (!noRateLimitDefect && requestCounter > 5 && String(req.headers['user-agent'] || '').includes('OneSpec-RateBurst')) {
      res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': '10' });
      res.end(JSON.stringify({ error: 'Too Many Requests' }));
      return;
    }

    if (stackTraceDefect && (url.searchParams.has('__onespec_err') || url.pathname === '/api/debug/crash')) {
      res.writeHead(500, { 'Content-Type': 'text/plain' });
      res.end('Error: Unhandled DB failure\n    at Object.handler (/app/src/routes/orders.ts:42:11)\n    at processTicksAndRejections');
      return;
    }

    if (url.pathname === '/openapi.json') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(OPENAPI_SPEC));
      return;
    }

    if (url.pathname === '/api/health' || url.pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', service: 'benchmark-api' }));
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/auth/login') {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
      });
      req.on('end', () => {
        let payload: { email?: string; password?: string } = {};
        try {
          payload = JSON.parse(body || '{}');
        } catch {}
        if (payload.email === 'known@example.test' && payload.password === 'correct-pass') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ token: 'bench-valid-token' }));
          return;
        }
        if (userEnumDefect) {
          if (payload.email !== 'known@example.test') {
            res.writeHead(404, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'User not found' }));
            return;
          }
          res.writeHead(401, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Incorrect password' }));
          return;
        }
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Invalid credentials' }));
      });
      return;
    }

    const authorized = req.headers.authorization === 'Bearer bench-valid-token';

    if (url.pathname === '/api/admin/audit-logs') {
      if (!unauthDefect && !authorized) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Unauthorized' }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ logs: [{ id: 1, actor: 'admin', action: 'EXPORT_KEYS' }] }));
      return;
    }

    if (url.pathname === '/api/orders') {
      if (!unauthDefect && !authorized) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Unauthorized' }));
        return;
      }
      if (req.method === 'POST') {
        res.writeHead(201, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ id: 'ORD-NEW' }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ orders: [{ id: 'ORD-01', total: 120 }] }));
      return;
    }

    if (url.pathname === '/api/debug/crash') {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Invalid debug parameter' }));
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;

  return {
    name: 'api-service',
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
