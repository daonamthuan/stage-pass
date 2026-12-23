import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';

/** The API's config accepts only `postgresql://`; Testcontainers builds a `postgres://` URL. */
export function toDatabaseUrl(container: StartedPostgreSqlContainer): string {
  return container.getConnectionUri().replace(/^postgres:/, 'postgresql:');
}
