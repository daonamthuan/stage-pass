import { randomUUID } from 'node:crypto';

import pg from 'pg';

import { readEnvFile } from './support/env-file.js';
import { getFreePort } from './support/free-port.js';
import { run } from './support/run.js';

// User Story 2: one command starts the local database (spec AC-01.5). The check uses its own
// Compose project name and a free port, so it never touches a developer's running stack.

function required(values: Record<string, string>, name: string): string {
  const value = values[name];
  if (value === undefined || value === '') {
    throw new Error(`.env.example does not define ${name}.`);
  }
  return value;
}

describe('local infrastructure (US-02)', () => {
  const project = `sp-check-${randomUUID().slice(0, 8)}`;

  afterAll(async () => {
    // A failed teardown would leave the sp-check-* container and its volume behind unnoticed.
    const down = await run(`docker compose -p ${project} down -v`);
    if (down.exitCode !== 0) {
      throw new Error(`docker compose down failed for ${project}:\n${down.stderr}`);
    }
  });

  it('AC-01.5: one command starts Postgres from the example settings, and it accepts connections', async () => {
    const env = readEnvFile('.env.example');
    const port = await getFreePort();
    env.POSTGRES_PORT = String(port);

    const up = await run(`docker compose -p ${project} up -d --wait`, { env });
    expect(up.exitCode).toBe(0);

    const client = new pg.Client({
      host: '127.0.0.1',
      port,
      user: required(env, 'POSTGRES_USER'),
      password: required(env, 'POSTGRES_PASSWORD'),
      database: required(env, 'POSTGRES_DB'),
    });
    await client.connect();
    try {
      const result = await client.query<{ ok: number }>('SELECT 1 AS ok');
      expect(result.rows).toEqual([{ ok: 1 }]);
    } finally {
      await client.end();
    }
  });
});
