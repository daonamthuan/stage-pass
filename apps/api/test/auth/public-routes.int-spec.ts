import type { Server } from 'node:http';

import { type INestApplication, RequestMethod, type Type } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { DiscoveryService, MetadataScanner, ModulesContainer, Reflector } from '@nestjs/core';
import request from 'supertest';

import { IS_PUBLIC } from '../../src/auth/access/public.decorator.js';
import { startApp } from '../support/app.js';
import { startDatabase, type TestDatabase } from '../support/database.js';

const APPROVED_PUBLIC_ROUTES = [
  'GET /health/live',
  'GET /health/ready',
  'POST /auth/login',
  'POST /auth/logout',
  'POST /auth/refresh',
  'POST /auth/register',
];
// User Story 6 builds these and removes this list.
const NOT_BUILT_YET = ['POST /auth/logout', 'POST /auth/refresh'];
const EXPECTED_ROUTES = APPROVED_PUBLIC_ROUTES.filter((route) => !NOT_BUILT_YET.includes(route));

const UNAUTHORIZED = 401;

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

interface Controller extends Type {
  prototype: Record<string, () => unknown>;
}

interface Route {
  name: string;
  isMarkedPublic: boolean;
}

function routesOf(app: INestApplication): Route[] {
  const scanner = new MetadataScanner();
  const reflector = new Reflector();
  return new DiscoveryService(app.get(ModulesContainer)).getControllers().flatMap((wrapper) => {
    const controller = wrapper.metatype as Controller;
    const prefix = String(Reflect.getMetadata(PATH_METADATA, controller));
    return scanner.getAllMethodNames(controller.prototype).flatMap((methodName) => {
      const handler = controller.prototype[methodName] ?? ((): void => undefined);
      const method = Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod | undefined;
      if (method === undefined) {
        return [];
      }
      const path = String(Reflect.getMetadata(PATH_METADATA, handler));
      const isMarkedPublic =
        reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC, [handler, controller]) === true;
      return [{ name: `${RequestMethod[method]} /${prefix}/${path}`, isMarkedPublic }];
    });
  });
}

describe('public endpoints (US-02)', () => {
  let database: TestDatabase;
  let app: INestApplication<Server>;

  beforeAll(async () => {
    database = await startDatabase();
    ({ app } = await startApp({ databaseUrl: database.url }));
  });

  afterAll(async () => {
    await app.close();
    await database.stop();
  });

  async function isOpen(route: string): Promise<boolean> {
    const [method = '', path = ''] = route.split(' ');
    const response = await request(app.getHttpServer())[method.toLowerCase() as Method](path);
    return response.status !== UNAUTHORIZED;
  }

  it('AC-02.13: only the approved endpoints answer without a token (SC-002)', async () => {
    const routes = routesOf(app);
    const openRoutes: string[] = [];
    for (const { name } of routes) {
      if (await isOpen(name)) {
        openRoutes.push(name);
      }
    }

    // Control: the list does contain protected endpoints.
    expect(routes.map(({ name }) => name)).toEqual(
      expect.arrayContaining(['GET /users/me', 'PUT /users/:userId/role']),
    );
    expect(openRoutes.sort()).toEqual(EXPECTED_ROUTES);
  });

  it('AC-02.13: only the approved endpoints are marked public, also if they answer 401 themselves', () => {
    const marked = routesOf(app).filter(({ isMarkedPublic }) => isMarkedPublic);

    expect(marked.map(({ name }) => name).sort()).toEqual(EXPECTED_ROUTES);
  });
});
