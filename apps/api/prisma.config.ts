import { defineConfig } from 'prisma/config';

// `env('DATABASE_URL')` would throw when the variable is missing, which breaks `prisma generate`
// in CI.
const databaseUrl = process.env.DATABASE_URL;

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  ...(databaseUrl === undefined ? {} : { datasource: { url: databaseUrl } }),
});
