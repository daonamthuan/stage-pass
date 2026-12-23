import type { Server } from 'node:http';

import type { INestApplication } from '@nestjs/common';
import type { components } from '@stagepass/contracts';
import request, { type Response } from 'supertest';

export type Credentials = components['schemas']['LoginRequest'];
export type TokenPair = components['schemas']['TokenPair'];
export type UserAccount = components['schemas']['UserAccount'];

const CREATED = 201;
const OK = 200;

export async function registerAccount(
  app: INestApplication<Server>,
  credentials: Credentials,
): Promise<UserAccount> {
  const response = await request(app.getHttpServer())
    .post('/auth/register')
    .send(credentials)
    .expect(CREATED);
  return response.body as UserAccount;
}

export async function logIn(
  app: INestApplication<Server>,
  credentials: Credentials,
): Promise<TokenPair> {
  const response = await request(app.getHttpServer())
    .post('/auth/login')
    .send(credentials)
    .expect(OK);
  return response.body as TokenPair;
}

// The next functions return the response as it is, because many tests expect a refusal.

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

export async function putRole(
  app: INestApplication<Server>,
  { accessToken, userId, body }: { accessToken: string; userId: string; body: object },
): Promise<Response> {
  return request(app.getHttpServer())
    .put(`/users/${userId}/role`)
    .set('Authorization', `Bearer ${accessToken}`)
    .send(body);
}

export async function registerAndLogIn(
  app: INestApplication<Server>,
  credentials: Credentials,
): Promise<{ account: UserAccount; tokens: TokenPair }> {
  const account = await registerAccount(app, credentials);
  const tokens = await logIn(app, credentials);
  return { account, tokens };
}
