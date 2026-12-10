import { getFreePort } from './support/free-port.js';
import { type RunningServer, startServer } from './support/server.js';

// User Story 2: the built web placeholder serves (spec AC-01.9). `test:repo` builds every
// package first, so `apps/web/.next` exists. Replaced by a Playwright test in Phase 5 (ADR 0002).

describe('web placeholder (US-02)', () => {
  let server: RunningServer | undefined;

  afterAll(async () => {
    await server?.stop();
  });

  it('AC-01.9: the web app serves the placeholder page', async () => {
    const port = await getFreePort();
    const url = `http://127.0.0.1:${String(port)}/`;
    server = await startServer({
      script: 'node_modules/next/dist/bin/next',
      args: ['start', '--port', String(port), '--hostname', '127.0.0.1'],
      cwd: 'apps/web',
      readyUrl: url,
    });

    const response = await fetch(url);
    const body = await response.text();

    expect(response.status).toBe(200);
    // A heading, not just the <title> the layout already sets.
    expect(body).toMatch(/<h1[^>]*>StagePass<\/h1>/);
    expect(body).toContain('Coming soon.');
  });
});
