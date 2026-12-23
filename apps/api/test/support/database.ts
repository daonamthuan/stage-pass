import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';

import { PostgreSqlContainer } from '@testcontainers/postgresql';

const POSTGRES_IMAGE = 'postgres:18-alpine';
const API_ROOT = path.resolve(import.meta.dirname, '../..');
const PRISMA_CLI = 'node_modules/prisma/build/index.js';

const execFileAsync = promisify(execFile);

export interface TestDatabase {
  url: string;
  containerId: string;
  stop: () => Promise<void>;
}

export async function startDatabase(): Promise<TestDatabase> {
  const container = await new PostgreSqlContainer(POSTGRES_IMAGE).start();
  const stop = async (): Promise<void> => {
    await container.stop({ remove: true });
  };
  // The API's config accepts only `postgresql://`; Testcontainers builds a `postgres://` URL.
  const url = container.getConnectionUri().replace(/^postgres:/, 'postgresql:');
  try {
    await execFileAsync(process.execPath, [PRISMA_CLI, 'migrate', 'deploy'], {
      cwd: API_ROOT,
      env: { ...process.env, DATABASE_URL: url },
    });
  } catch (error) {
    await stop();
    throw error;
  }
  return { url, containerId: container.getId(), stop };
}
