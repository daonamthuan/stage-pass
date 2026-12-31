import { Prisma, type PrismaClient } from '../../src/generated/prisma/client.js';

export async function whileCommitsAreRefused(
  client: PrismaClient,
  change: 'UPDATE ON users' | 'INSERT ON refresh_tokens' | 'UPDATE ON sessions' | 'INSERT ON seats',
  run: () => Promise<void>,
): Promise<void> {
  await client.$executeRaw`
    CREATE FUNCTION refuse_commit() RETURNS trigger LANGUAGE plpgsql
    AS $$ BEGIN RAISE EXCEPTION 'refused at the commit'; END $$`;
  await client.$executeRaw`
    CREATE CONSTRAINT TRIGGER refuse_commit AFTER ${Prisma.raw(change)}
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION refuse_commit()`;
  try {
    await run();
  } finally {
    await client.$executeRaw`DROP FUNCTION refuse_commit CASCADE`;
  }
}
