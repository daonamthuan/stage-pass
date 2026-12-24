import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';

import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';

const POSTGRES_IMAGE = 'postgres:18-alpine';
const API_ROOT = path.resolve(import.meta.dirname, '../..');
const PRISMA_CLI = 'node_modules/prisma/build/index.js';

const execFileAsync = promisify(execFile);

export interface TestDatabase {
  url: string;
  stop: () => Promise<void>;
}

/** The API's config accepts only `postgresql://`; Testcontainers builds a `postgres://` URL. */
export function toDatabaseUrl(container: StartedPostgreSqlContainer): string {
  return container.getConnectionUri().replace(/^postgres:/, 'postgresql:');
}

/** A database with the real migrations applied. */
export async function startDatabase(): Promise<TestDatabase> {
  const container = await new PostgreSqlContainer(POSTGRES_IMAGE).start();
  const stop = async (): Promise<void> => {
    await container.stop({ remove: true });
  };
  const url = toDatabaseUrl(container);
  try {
    await execFileAsync(process.execPath, [PRISMA_CLI, 'migrate', 'deploy'], {
      cwd: API_ROOT,
      env: { ...process.env, DATABASE_URL: url },
    });
  } catch (error) {
    await stop();
    throw error;
  }
  return { url, stop };
}
