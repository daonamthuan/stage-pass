import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';

import { getFreePort } from './support/free-port.js';
import { expectSuccess, outputOf, run, type RunResult } from './support/run.js';
import { type RunningServer, startServer } from './support/server.js';

// `test:repo` builds every package first, so `apps/api/dist/main.js` exists.

const REAL_CONTRACT = 'packages/contracts/openapi.yaml';
const DRIFTED_CONTRACT = 'tests/repo/fixtures/contract/drifted-openapi.yaml';
const MIGRATE = 'pnpm --filter @stagepass/api prisma migrate deploy';

describe('contract check (US-01)', () => {
  let database: StartedPostgreSqlContainer | undefined;
  let api: RunningServer | undefined;
  let apiUrl: string;

  async function contractCheck(contract: string): Promise<RunResult> {
    return run(`node scripts/contract-check.mjs --url ${apiUrl} ${contract}`);
  }

  beforeAll(async () => {
    database = await new PostgreSqlContainer('postgres:18-alpine').start();
    // The API's config accepts only `postgresql://`; Testcontainers builds a `postgres://` URL.
    const databaseUrl = database.getConnectionUri().replace(/^postgres:/, 'postgresql:');

    expectSuccess(await run(MIGRATE, { env: { DATABASE_URL: databaseUrl } }));

    const port = await getFreePort();
    apiUrl = `http://localhost:${String(port)}`;
    api = await startServer({
      script: 'dist/main.js',
      cwd: 'apps/api',
      env: {
        DATABASE_URL: databaseUrl,
        API_PORT: String(port),
        LOG_LEVEL: 'warn',
        JWT_ACCESS_SECRET: 'contract-check-only-jwt-access-secret',
      },
      readyUrl: `http://127.0.0.1:${String(port)}/health/live`,
    });
  });

  afterAll(async () => {
    await api?.stop();
    await database?.stop({ remove: true });
  });

  it('AC-01.15: fails and reports the mismatch when the API no longer matches the contract', async () => {
    const result = await contractCheck(DRIFTED_CONTRACT);

    expect(result.exitCode).not.toBe(0);
    const output = outputOf(result);
    // The drifted contract dropped `checks` from the readiness response.
    expect(output).toContain('/health/ready');
    expect(output).toContain("'checks' was unexpected");
  });

  it('AC-01.15: passes when the API matches the real contract (control)', async () => {
    const result = await contractCheck(REAL_CONTRACT);

    expectSuccess(result);
  });
});
