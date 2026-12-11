import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';

import { getFreePort } from './support/free-port.js';
import { run } from './support/run.js';
import { type RunningServer, startServer } from './support/server.js';

// User Story 3: the contract check catches an API that drifts from its contract (spec AC-01.15,
// FR-013). It runs the real, built API against a disposable Postgres. `test:repo` builds every
// package first, so `apps/api/dist/main.js` exists.

const REAL_CONTRACT = 'packages/contracts/openapi.yaml';
const DRIFTED_CONTRACT = 'tests/repo/fixtures/contract/drifted-openapi.yaml';

describe('contract check (US-03)', () => {
  let database: StartedPostgreSqlContainer | undefined;
  let api: RunningServer | undefined;
  let apiUrl: string;

  async function contractCheck(contract: string): Promise<{ exitCode: number; output: string }> {
    const result = await run(`node scripts/contract-check.mjs --url ${apiUrl} ${contract}`);
    return { exitCode: result.exitCode, output: `${result.stdout}\n${result.stderr}` };
  }

  beforeAll(async () => {
    database = await new PostgreSqlContainer('postgres:18-alpine').start();
    // The API's config accepts only `postgresql://`; Testcontainers builds a `postgres://` URL.
    const databaseUrl = database.getConnectionUri().replace(/^postgres:/, 'postgresql:');

    const port = await getFreePort();
    apiUrl = `http://localhost:${String(port)}`;
    api = await startServer({
      script: 'dist/main.js',
      cwd: 'apps/api',
      // eslint-disable-next-line @typescript-eslint/naming-convention -- environment variable names
      env: { DATABASE_URL: databaseUrl, API_PORT: String(port), LOG_LEVEL: 'warn' },
      readyUrl: `http://127.0.0.1:${String(port)}/health/live`,
    });
  });

  afterAll(async () => {
    await api?.stop();
    await database?.stop({ remove: true });
  });

  it('AC-01.15: fails and reports the mismatch when the API no longer matches the contract', async () => {
    const { exitCode, output } = await contractCheck(DRIFTED_CONTRACT);

    expect(exitCode).not.toBe(0);
    // The drifted contract dropped `checks` from the readiness response.
    expect(output).toContain('/health/ready');
    expect(output).toContain("'checks' was unexpected");
  });

  it('AC-01.15: passes when the API matches the real contract (control)', async () => {
    const { exitCode, output } = await contractCheck(REAL_CONTRACT);

    expect({ exitCode, output }).toMatchObject({ exitCode: 0 });
  });
});
