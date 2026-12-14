import http from 'node:http';

export interface BenchmarkFixtureOptions {
  clean?: boolean;
  disabledDefects?: Iterable<string>;
}

export interface StartedBenchmarkServer {
  name: 'static-site' | 'spa-crud' | 'api-service';
  baseUrl: string;
  close: () => Promise<void>;
}

export function isDefectEnabled(opts: BenchmarkFixtureOptions | undefined, defectId: string): boolean {
  if (opts?.clean) return false;
  if (!opts?.disabledDefects) return true;
  for (const id of opts.disabledDefects) {
    if (id === defectId) return false;
  }
  return true;
}

function applySecurityHeaders(res: http.ServerResponse, opts?: BenchmarkFixtureOptions): void {
  if (!isDefectEnabled(opts, 'DEF-10')) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'unsafe-inline'; frame-ancestors 'none'");
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  }
}

export async function startStaticSiteFixture(
  options?: BenchmarkFixtureOptions
): Promise<StartedBenchmarkServer> {
  const deadButton = isDefectEnabled(options, 'DEF-01');

  const server = http.createServer((req, res) => {
    applySecurityHeaders(res, options);
    const urlPath = (req.url || '/').split('?')[0];

    if (req.method === 'POST' && urlPath === '/contact/submit') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    const nav = `<nav><a href="/">Home</a> <a href="/about">About</a> <a href="/contact">Contact</a></nav>`;
    if (urlPath === '/' || urlPath === '') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><html><head><title>Static Home</title></head><body>${nav}<main><h1>Benchmark Static Portal</h1><a id="cta-contact" href="/contact">Contact Us</a></main></body></html>`);
      return;
    }
    if (urlPath === '/about') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><html><head><title>About</title></head><body>${nav}<main><h1>About Static Portal</h1><p>Version 1.0</p></main></body></html>`);
      return;
    }
    if (urlPath === '/contact') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><html><head><title>Contact</title></head><body>${nav}<main>
        <h1>Contact</h1>
        <form id="contact-form">
          <label for="contact-email">Email</label>
          <input id="contact-email" name="email" type="email" required />
          <label for="contact-msg">Message</label>
          <textarea id="contact-msg" name="message"></textarea>
          <button type="submit">Send</button>
        </form>
        <button id="help-trigger" type="button">Open Help</button>
        <div id="help-status"></div>
        <script>
          const btn = document.getElementById('help-trigger');
          const dead = ${deadButton ? 'true' : 'false'};
          if (!dead && btn) {
            btn.addEventListener('click', () => {
              document.getElementById('help-status').textContent = 'Help opened';
            });
          }
          document.getElementById('contact-form').addEventListener('submit', async (e) => {
            e.preventDefault();
            const email = document.getElementById('contact-email').value.trim();
            if (!email) {
              document.getElementById('contact-email').setAttribute('aria-invalid', 'true');
              return;
            }
            await fetch('/contact/submit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) });
          });
        </script>
      </main></body></html>`);
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;

  return {
    name: 'static-site',
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
