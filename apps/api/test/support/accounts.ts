import type { Server } from 'node:http';

import type { INestApplication } from '@nestjs/common';
import type { components } from '@stagepass/contracts';
import request, { type Response } from 'supertest';

import { PrismaService } from '../../src/database/prisma.service.js';
import type { Role } from '../../src/generated/prisma/client.js';
import { TEST_USER_ID } from './database.js';

type Credentials = components['schemas']['LoginRequest'];
type TokenPair = components['schemas']['TokenPair'];
type UserAccount = components['schemas']['UserAccount'];

export interface LoggedInUser extends TokenPair {
  account: UserAccount;
}

async function register(
  app: INestApplication<Server>,
  credentials: Credentials,
): Promise<UserAccount> {
  const response = await request(app.getHttpServer())
    .post('/auth/register')
    .send(credentials)
    .expect(201);
  return response.body as UserAccount;
}

export async function logIn(
  app: INestApplication<Server>,
  credentials: Credentials,
): Promise<TokenPair> {
  const response = await request(app.getHttpServer())
    .post('/auth/login')
    .send(credentials)
    .expect(200);
  return response.body as TokenPair;
}

export async function registerAndLogIn(
  app: INestApplication<Server>,
  credentials: Credentials,
): Promise<LoggedInUser> {
  const account = await register(app, credentials);
  return { account, ...(await logIn(app, credentials)) };
}

export async function logInWithRole(
  app: INestApplication<Server>,
  { role, ...credentials }: Credentials & { role: Role },
): Promise<LoggedInUser> {
  const { id, email } = await register(app, credentials);
  const prisma = app.get(PrismaService, { strict: false });
  await prisma.user.update({ where: { id }, data: { role, updatedBy: TEST_USER_ID } });
  return { account: { id, email, role }, ...(await logIn(app, credentials)) };
}

export async function refresh(
  app: INestApplication<Server>,
  refreshToken: string,
): Promise<Response> {
  return request(app.getHttpServer()).post('/auth/refresh').send({ refreshToken });
}

export async function logOut(
  app: INestApplication<Server>,
  refreshToken: string,
): Promise<Response> {
  return request(app.getHttpServer()).post('/auth/logout').send({ refreshToken });
}

export async function logOutEverywhere(
  app: INestApplication<Server>,
  accessToken: string,
): Promise<Response> {
  return request(app.getHttpServer())
    .post('/auth/logout-all')
    .auth(accessToken, { type: 'bearer' });
}
