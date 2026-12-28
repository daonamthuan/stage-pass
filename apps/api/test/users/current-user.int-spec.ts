import type { Server } from 'node:http';

import type { INestApplication } from '@nestjs/common';
import request, { type Test } from 'supertest';

import { PrismaService } from '../../src/database/prisma.service.js';
import { type LoggedInUser, registerAndLogIn } from '../support/accounts.js';
import { startApp } from '../support/app.js';
import { startDatabase, TEST_USER_ID, type TestDatabase } from '../support/database.js';
import { expectProblem } from '../support/problem.js';

const PASSWORD = 'correct-horse-1';

describe('GET /users/me (US-09)', () => {
  let database: TestDatabase;
  let app: INestApplication<Server>;
  let prisma: PrismaService;
  let ana: LoggedInUser;
  let binh: LoggedInUser;

  beforeAll(async () => {
    database = await startDatabase();
    ({ app } = await startApp({ databaseUrl: database.url }));
    prisma = app.get(PrismaService, { strict: false });
  });

  beforeEach(async () => {
    await prisma.user.deleteMany();
    ana = await registerAndLogIn(app, { email: 'ana@example.com', password: PASSWORD });
    binh = await registerAndLogIn(app, { email: 'binh@example.com', password: PASSWORD });
  });

  afterAll(async () => {
    await app.close();
    await database.stop();
  });

  function getMe({ accessToken }: LoggedInUser, query = ''): Test {
    return request(app.getHttpServer())
      .get(`/users/me${query}`)
      .set('Authorization', `Bearer ${accessToken}`);
  }

  it('AC-09.1: answers each user with exactly their own ID, email and role', async () => {
    const anaResponse = await getMe(ana);
    const binhResponse = await getMe(binh);

    expect(anaResponse.status).toBe(200);
    expect(anaResponse.body).toEqual({
      id: ana.account.id,
      email: 'ana@example.com',
      role: 'customer',
    });
    expect(binhResponse.status).toBe(200);
    expect(binhResponse.body).toEqual(binh.account);
  });

  it('AC-09.1: shows the stored role, also when the token names an older one', async () => {
    await prisma.user.update({
      where: { id: ana.account.id },
      data: { role: 'organizer', updatedBy: TEST_USER_ID },
    });

    const response = await getMe(ana);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ...ana.account, role: 'organizer' });
  });

  it('AC-09.2: ignores another ID and role in the address, the headers and the body', async () => {
    const { id } = binh.account;

    const response = await getMe(ana, `?id=${id}&userId=${id}&role=admin`)
      .set({ 'X-User-Id': id, 'X-Role': 'admin' })
      .send({ id, userId: id, role: 'admin' });

    expect(response.status).toBe(200);
    expect(response.body).toEqual(ana.account);
  });

  it('AC-09.4: refuses a valid token whose account does not exist any more', async () => {
    await prisma.user.delete({ where: { id: ana.account.id } });

    const response = await getMe(ana);

    expectProblem(response, { status: 401, code: 'UNAUTHORIZED' });
    expect(response.headers['www-authenticate']).toBe('Bearer');
  });
});
