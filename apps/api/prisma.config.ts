import { defineConfig } from 'prisma/config';

// Prisma does not load .env files. Commands that need the database read DATABASE_URL from
// the environment (run them through `node --env-file-if-exists=.env`, research R10).
// `env('DATABASE_URL')` would throw when the variable is missing, which breaks
// `prisma generate` in CI, where there is no database and no .env file.
const databaseUrl = process.env.DATABASE_URL;

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  ...(databaseUrl === undefined ? {} : { datasource: { url: databaseUrl } }),
});
