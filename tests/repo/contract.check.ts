import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import pg from 'pg';

import { getFreePort } from './support/free-port.js';
import { run } from './support/run.js';
import { type RunningServer, startServer } from './support/server.js';

// `test:repo` builds every package first, so `apps/api/dist/main.js` exists.

const REAL_CONTRACT = 'packages/contracts/openapi.yaml';
const DRIFTED_CONTRACT = 'tests/repo/fixtures/contract/drifted-openapi.yaml';

const MIGRATE = 'pnpm --filter @stagepass/api prisma migrate deploy';
const TEST_JWT_SECRET = 'repository-checks-only-jwt-access-secret';
const INITIAL_ADMIN = {
  INITIAL_ADMIN_EMAIL: 'admin@example.com',
  INITIAL_ADMIN_PASSWORD: 'repository-checks-only',
};
const JWT = /eyJ[\w-]+\.eyJ/;

describe('contract check (US-01)', () => {
  let database: StartedPostgreSqlContainer | undefined;
  let api: RunningServer | undefined;
  let apiUrl: string;

  async function contractCheck(contract: string): Promise<{ exitCode: number; output: string }> {
    const result = await run(`node scripts/contract-check.mjs --url ${apiUrl} ${contract}`, {
      env: INITIAL_ADMIN,
    });
    return { exitCode: result.exitCode, output: `${result.stdout}\n${result.stderr}` };
  }

  beforeAll(async () => {
    database = await new PostgreSqlContainer('postgres:18-alpine').start();
    // The API's config accepts only `postgresql://`; Testcontainers builds a `postgres://` URL.
    const databaseUrl = database.getConnectionUri().replace(/^postgres:/, 'postgresql:');

    const migration = await run(MIGRATE, { env: { DATABASE_URL: databaseUrl } });
    if (migration.exitCode !== 0) {
      throw new Error(`Migrations failed:\n${migration.stdout}\n${migration.stderr}`);
    }

    const port = await getFreePort();
    apiUrl = `http://localhost:${String(port)}`;
    api = await startServer({
      script: 'dist/main.js',
      cwd: 'apps/api',
      env: {
        DATABASE_URL: databaseUrl,
        API_PORT: String(port),
        LOG_LEVEL: 'warn',
        JWT_ACCESS_SECRET: TEST_JWT_SECRET,
        ...INITIAL_ADMIN,
      },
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
    // A failure prints the request that caused it, but not the admin's token.
    expect(output).toContain('Authorization');
    expect(output).not.toMatch(JWT);
  });

  it('AC-01.15: passes when the API matches the real contract (control)', async () => {
    const { exitCode, output } = await contractCheck(REAL_CONTRACT);

    expect({ exitCode, output }).toMatchObject({ exitCode: 0 });
    expect(output).toContain('Logged in as the initial admin');
  });

  it('AC-01.15: does not send the admin password over plain HTTP to another machine', async () => {
    const { exitCode, stderr } = await run(
      'node scripts/contract-check.mjs --url http://api.example.test',
      { env: INITIAL_ADMIN },
    );

    expect(exitCode).toBe(1);
    expect(stderr).toContain('needs an https:// URL');
  });

  it('AC-01.15: stops when the initial admin has lost the admin role', async () => {
    const client = new pg.Client({ connectionString: database?.getConnectionUri() });
    await client.connect();
    try {
      await client.query("UPDATE users SET role = 'customer' WHERE email = $1", [
        INITIAL_ADMIN.INITIAL_ADMIN_EMAIL,
      ]);
    } finally {
      await client.end();
    }

    const { exitCode, output } = await contractCheck(REAL_CONTRACT);

    expect(exitCode).toBe(1);
    expect(output).toContain('no longer an admin');
  });
});
