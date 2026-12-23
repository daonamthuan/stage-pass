import type { Server } from 'node:http';

import {
  type CanActivate,
  Controller,
  type ExecutionContext,
  type INestApplication,
  Post,
} from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request, { type Response } from 'supertest';

import type { Role } from '../../users/role.js';
import type { MaybeAuthenticatedRequest } from './authenticated-user.js';
import { Roles } from './roles.decorator.js';
import { RolesGuard } from './roles.guard.js';

/** Stands in for AccessTokenGuard: the test names the role in a header. */
class FakeAuthentication implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const http = context.switchToHttp().getRequest<MaybeAuthenticatedRequest>();
    const role = http.headers['x-test-role'] as Role | undefined;
    if (role !== undefined) {
      http.user = { userId: 'user-1', role, sessionId: 'session-1' };
    }
    return true;
  }
}

@Controller()
class HandlerController {
  @Post('any-role')
  anyRole(): string {
    return 'done';
  }

  @Roles('admin')
  @Post('admin-only')
  adminOnly(): string {
    return 'done';
  }

  @Roles('organizer', 'admin')
  @Post('two-roles')
  twoRoles(): string {
    return 'done';
  }
}

@Roles('admin')
@Controller('admin-controller')
class AdminController {
  @Post()
  inherited(): string {
    return 'done';
  }
}

describe('RolesGuard (FR-011)', () => {
  let app: INestApplication<Server>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [HandlerController, AdminController],
      providers: [
        { provide: APP_GUARD, useClass: FakeAuthentication },
        { provide: APP_GUARD, useClass: RolesGuard },
      ],
    }).compile();
    app = moduleRef.createNestApplication<INestApplication<Server>>();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  async function post(path: string, role?: Role, body: object = {}): Promise<Response> {
    const pending = request(app.getHttpServer()).post(path).send(body);
    return role === undefined ? pending : pending.set('x-test-role', role);
  }

  it.each<[string, Role]>([
    ['/admin-only', 'customer'],
    ['/admin-only', 'organizer'],
    ['/two-roles', 'customer'],
    ['/admin-controller', 'organizer'],
  ])('AC-02.11: %s refuses the role %s', async (path, role) => {
    const response = await post(path, role);

    expect(response.status).toBe(403);
    expect(response.body).toMatchObject({ code: 'FORBIDDEN' });
  });

  it('AC-02.11: a role in the request body changes nothing (FR-012)', async () => {
    const response = await post('/admin-only', 'customer', { role: 'admin' });

    expect(response.status).toBe(403);
  });

  it('AC-02.11: refuses a request without an identity', async () => {
    expect((await post('/admin-only')).status).toBe(403);
  });

  it.each<[string, Role]>([
    ['/admin-only', 'admin'],
    ['/two-roles', 'organizer'],
    ['/two-roles', 'admin'],
    ['/admin-controller', 'admin'],
    ['/any-role', 'customer'],
  ])('AC-02.12: %s allows the role %s', async (path, role) => {
    expect((await post(path, role)).status).toBe(201);
  });
});
