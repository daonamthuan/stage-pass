import type { Server } from 'node:http';

import type { INestApplication } from '@nestjs/common';
import type { components } from '@stagepass/contracts';
import request from 'supertest';

type Credentials = components['schemas']['LoginRequest'];
type TokenPair = components['schemas']['TokenPair'];
type UserAccount = components['schemas']['UserAccount'];

export interface LoggedInUser {
  account: UserAccount;
  accessToken: string;
}

export async function registerAndLogIn(
  app: INestApplication<Server>,
  credentials: Credentials,
): Promise<LoggedInUser> {
  const server = app.getHttpServer();
  const registration = await request(server).post('/auth/register').send(credentials).expect(201);
  const login = await request(server).post('/auth/login').send(credentials).expect(200);
  return {
    account: registration.body as UserAccount,
    accessToken: (login.body as TokenPair).accessToken,
  };
}
