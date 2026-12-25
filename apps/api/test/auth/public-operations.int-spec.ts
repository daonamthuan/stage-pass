import type { Server } from 'node:http';

import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';

import { AccessTokenService } from '../../src/auth/tokens/access-token.service.js';
import { startApp, TEST_JWT_ACCESS_SECRET } from '../support/app.js';
import { expectProblem } from '../support/problem.js';

const APPROVED_PUBLIC_OPERATIONS = [
  'GET /events',
  'GET /events/:eventId',
  'GET /events/:eventId/seats',
  'GET /health/live',
  'GET /health/ready',
  'POST /auth/login',
  'POST /auth/register',
];

/** The logger is mounted as a route, so Express lists it next to the operations. */
const LOGGER_PATH = '/{*splat}';

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

interface Operation {
  method: Method;
  path: string;
}

interface ExpressLayer {
  route?: { path: string; methods: Partial<Record<Method, boolean>> };
}

function operationsOf(app: INestApplication): Operation[] {
  const express = app.getHttpAdapter().getInstance() as { router: { stack: ExpressLayer[] } };
  const routes = express.router.stack.flatMap(({ route }) => (route === undefined ? [] : [route]));
  const operations = routes.filter(({ path }) => path !== LOGGER_PATH);
  // A catch-all operation would have the same path as the logger and must not hide behind it.
  expect(routes).toHaveLength(operations.length + 1);
  return operations.flatMap(({ path, methods }) =>
    Object.keys(methods).map((method) => ({ method: method as Method, path })),
  );
}

describe('operations without a token and without a database (US-09)', () => {
  let app: INestApplication<Server>;

  beforeAll(async () => {
    ({ app } = await startApp());
  });

  afterAll(async () => {
    await app.close();
  });

  it('AC-09.6: only the approved operations let a call without a token through', async () => {
    const open: string[] = [];
    const closed: string[] = [];
    for (const { method, path } of operationsOf(app)) {
      const response = await request(app.getHttpServer())[method](path);
      const { code } = response.body as { code?: string };
      (code === 'UNAUTHORIZED' ? closed : open).push(`${method.toUpperCase()} ${path}`);
    }

    expect(open.sort()).toEqual(APPROVED_PUBLIC_OPERATIONS);
    expect(closed).toContain('GET /users/me');
  });

  it('AC-09.3: refuses a call without a token also when the database cannot be reached', async () => {
    const response = await request(app.getHttpServer()).get('/users/me');

    expectProblem(response, { status: 401, code: 'UNAUTHORIZED' });
  });

  it('answers a valid token with 500, not 401, when the database cannot be reached', async () => {
    const signer = new AccessTokenService(new JwtService({ secret: TEST_JWT_ACCESS_SECRET }));
    const { token } = await signer.sign({
      userId: '6f1f0c5e-0b1c-4c55-9b6e-2f3d1f0a7c11',
      role: 'customer',
      sessionId: '0d9a3a52-7a41-4f0b-8a55-0a4f3f1f9d22',
    });

    const response = await request(app.getHttpServer())
      .get('/users/me')
      .set('Authorization', `Bearer ${token}`);

    expectProblem(response, { status: 500, code: 'INTERNAL_ERROR' });
  });
});
