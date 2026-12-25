import type { Server } from 'node:http';

import { Controller, type INestApplication, Post } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request, { type Response } from 'supertest';

import { AccessTokenService } from '../../src/auth/tokens/access-token.service.js';
import { Public } from '../../src/common/access/public.decorator.js';
import { Roles } from '../../src/common/access/roles.decorator.js';
import type { Role } from '../../src/generated/prisma/client.js';
import { startApp, TEST_JWT_ACCESS_SECRET } from '../support/app.js';
import type { LogCapture } from '../support/log-capture.js';
import { expectProblem } from '../support/problem.js';

const USER_ID = '6f1f0c5e-0b1c-4c55-9b6e-2f3d1f0a7c11';
const SESSION_ID = '0d9a3a52-7a41-4f0b-8a55-0a4f3f1f9d22';
const FORBIDDEN = { status: 403, code: 'FORBIDDEN' };
const INTERNAL_ERROR = { status: 500, code: 'INTERNAL_ERROR' };

let runs = 0;

function countRun(): object {
  runs += 1;
  return {};
}

@Controller('test')
class RolesController {
  @Roles('admin')
  @Post('admin-only')
  adminOnly(): object {
    return countRun();
  }

  @Roles('organizer', 'admin')
  @Post('two-roles')
  twoRoles(): object {
    return countRun();
  }

  @Post('no-role')
  noRole(): object {
    return countRun();
  }

  @Public()
  @Roles('admin')
  @Post('public-with-role')
  publicWithRole(): object {
    return countRun();
  }
}

describe('operations for some roles, without a database (US-10)', () => {
  const signer = new AccessTokenService(new JwtService({ secret: TEST_JWT_ACCESS_SECRET }));
  let app: INestApplication<Server>;
  let logs: LogCapture;

  beforeAll(async () => {
    ({ app, logs } = await startApp({ controllers: [RolesController] }));
  });

  beforeEach(() => {
    runs = 0;
  });

  afterAll(async () => {
    await app.close();
  });

  async function authorizationOf(role: Role): Promise<string> {
    const { token } = await signer.sign({ userId: USER_ID, role, sessionId: SESSION_ID });
    return `Bearer ${token}`;
  }

  async function call(operation: string, role: Role): Promise<Response> {
    return request(app.getHttpServer())
      .post(`/test/${operation}?role=admin`)
      .set('Authorization', await authorizationOf(role))
      .set('X-Role', 'admin')
      .send({ role: 'admin' });
  }

  it.each<[string, Role]>([
    ['admin-only', 'customer'],
    ['admin-only', 'organizer'],
    ['two-roles', 'customer'],
  ])('AC-10.2: %s refuses the role %s, whatever else the request says', async (operation, role) => {
    expectProblem(await call(operation, role), FORBIDDEN);
    expect(runs).toBe(0);
  });

  it.each<[string, Role]>([
    ['admin-only', 'admin'],
    ['two-roles', 'organizer'],
    ['two-roles', 'admin'],
    ['no-role', 'customer'],
    ['no-role', 'organizer'],
    ['no-role', 'admin'],
  ])('AC-10.2: %s lets the role %s through', async (operation, role) => {
    expect((await call(operation, role)).status).toBe(201);
    expect(runs).toBe(1);
  });

  it('AC-10.2: a call without a token gets 401, not 403', async () => {
    const response = await request(app.getHttpServer()).post('/test/admin-only');

    expectProblem(response, { status: 401, code: 'UNAUTHORIZED' });
    expect(runs).toBe(0);
  });

  it('AC-10.2: an operation that is public and names a role by mistake stays closed', async () => {
    expectProblem(await call('public-with-role', 'admin'), INTERNAL_ERROR);
    expect(runs).toBe(0);
  });

  it.each<[Role, { status: number; code: string }]>([
    ['admin', INTERNAL_ERROR],
    ['organizer', FORBIDDEN],
  ])('AC-10.2, AC-10.7: without a database, the role %s gets %j', async (role, expected) => {
    const response = await request(app.getHttpServer())
      .put(`/users/${USER_ID}/role`)
      .set('Authorization', await authorizationOf(role))
      .send({ role: 'customer' });

    expectProblem(response, expected);
    expect(logs.securityEventsOf(response)).toEqual([]);
  });
});
