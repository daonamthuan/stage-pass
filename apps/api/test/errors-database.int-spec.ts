import type { Server } from 'node:http';

import { Controller, type INestApplication, Post } from '@nestjs/common';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import request from 'supertest';

import { Public } from '../src/common/access/public.decorator.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { CORRELATION_HEADER } from '../src/logging/correlation-id.js';
import { startApp } from './support/app.js';
import { toDatabaseUrl } from './support/database.js';
import type { LogCapture } from './support/log-capture.js';
import { expectProblem } from './support/problem.js';

const POSTGRES_IMAGE = 'postgres:18-alpine';
const SECRET = 'ana@example.com';

@Controller('test')
class DatabaseController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Post('refused-row')
  async writeRefusedRow(): Promise<void> {
    await this.prisma.$executeRaw`INSERT INTO test_item (email, price) VALUES (${SECRET}, -1)`;
  }

  @Public()
  @Post('unconvertible-value')
  async writeUnconvertibleValue(): Promise<void> {
    await this.prisma.$executeRaw`INSERT INTO test_item (id) VALUES (${SECRET}::uuid)`;
  }
}

describe('database errors that quote data (US-06)', () => {
  let container: StartedPostgreSqlContainer;
  let app: INestApplication<Server>;
  let logs: LogCapture;

  /** Returns the logged cause, after checking that nothing repeats the data. */
  async function causeOfFailure(path: string): Promise<unknown> {
    // With a body, the cause keeps its correlation ID only if the parser keeps the logger's context.
    const response = await request(app.getHttpServer())
      .post(path)
      .set(CORRELATION_HEADER, path)
      .send({ email: SECRET });

    expectProblem(response, { status: 500, code: 'INTERNAL_ERROR' });
    expect(await logs.requestLinesFor(path)).toHaveLength(1);
    expect(response.text).not.toContain(SECRET);
    expect(logs.rawText()).not.toContain(SECRET);
    const causes = logs.linesFor(path).filter((line) => !('responseTime' in line));
    expect(causes).toHaveLength(1);
    return causes[0]?.err;
  }

  beforeAll(async () => {
    container = await new PostgreSqlContainer(POSTGRES_IMAGE).start();
    ({ app, logs } = await startApp({
      databaseUrl: toDatabaseUrl(container),
      controllers: [DatabaseController],
    }));
    await app.get(PrismaService).$executeRaw`
      CREATE TABLE test_item (
        id uuid,
        email text,
        price integer CONSTRAINT price_is_positive CHECK (price > 0)
      )`;
  });

  afterAll(async () => {
    await app.close();
    await container.stop();
  });

  it('AC-06.6: logs the constraint that refused a row, and none of its values', async () => {
    expect(await causeOfFailure('/test/refused-row')).toEqual({
      type: 'PrismaClientKnownRequestError',
      message: expect.stringContaining('price_is_positive') as string,
      stack: expect.stringContaining('writeRefusedRow') as string,
      code: expect.any(String) as string,
    });
  });

  it('AC-06.6: logs the kind of error for a value Postgres cannot convert, and not the value', async () => {
    expect(await causeOfFailure('/test/unconvertible-value')).toEqual({
      type: 'PrismaClientKnownRequestError',
      message: expect.stringContaining('SQLSTATE 22P02') as string,
      stack: expect.stringContaining('writeUnconvertibleValue') as string,
      code: expect.any(String) as string,
    });
  });
});
