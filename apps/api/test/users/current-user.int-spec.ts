import type { Server } from 'node:http';

import type { INestApplication } from '@nestjs/common';
import request, { type Response } from 'supertest';

import { PrismaService } from '../../src/database/prisma.service.js';
import { registerAndLogIn } from '../support/accounts.js';
import { startApp } from '../support/app.js';
import { startDatabase, type TestDatabase } from '../support/database.js';

const PASSWORD = 'correct-horse-1';

describe('GET /users/me (US-02)', () => {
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

  async function getMe(accessToken: string): Promise<Response> {
    return request(app.getHttpServer())
      .get('/users/me')
      .set('Authorization', `Bearer ${accessToken}`);
  }

  it("AC-02.8: returns the caller's own ID, email and role", async () => {
    const ana = await registerAndLogIn(app, { email: 'ana@example.com', password: PASSWORD });
    const binh = await registerAndLogIn(app, { email: 'binh@example.com', password: PASSWORD });

    const anaResponse = await getMe(ana.tokens.accessToken);
    const binhResponse = await getMe(binh.tokens.accessToken);

    expect(anaResponse.status).toBe(200);
    expect(anaResponse.body).toEqual({
      id: ana.account.id,
      email: 'ana@example.com',
      role: 'customer',
    });
    expect(binhResponse.body).toEqual(binh.account);
  });

  it('AC-02.8: refuses a valid token whose account is gone', async () => {
    const { account, tokens } = await registerAndLogIn(app, {
      email: 'gone@example.com',
      password: PASSWORD,
    });
    await app.get(PrismaService, { strict: false }).user.delete({ where: { id: account.id } });

    const response = await getMe(tokens.accessToken);

    expect(response.status).toBe(401);
    expect(response.body).toMatchObject({ code: 'UNAUTHORIZED' });
  });
});
