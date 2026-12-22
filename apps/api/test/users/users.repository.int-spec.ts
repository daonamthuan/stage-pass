import type { INestApplication } from '@nestjs/common';

import { EmailAlreadyRegisteredException } from '../../src/common/errors/problem.exception.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { type NewUser, UsersRepository } from '../../src/users/users.repository.js';
import { startApp } from '../support/app.js';
import { startDatabase, type TestDatabase } from '../support/database.js';

const UNKNOWN_ID = '6f1f0c5e-0b1c-4c55-9b6e-2f3d1f0a7c11';
const NEW_USER: NewUser = {
  email: 'ana@example.com',
  passwordHash: 'not-a-real-hash',
  role: 'organizer',
};

describe('UsersRepository', () => {
  let database: TestDatabase;
  let app: INestApplication;
  let users: UsersRepository;

  beforeAll(async () => {
    database = await startDatabase();
    ({ app } = await startApp({ databaseUrl: database.url }));
    users = app.get(UsersRepository, { strict: false });
  });

  beforeEach(async () => {
    await app.get(PrismaService, { strict: false }).user.deleteMany();
  });

  afterAll(async () => {
    await app.close();
    await database.stop();
  });

  it('finds a created user by email and by ID', async () => {
    const created = await users.create(NEW_USER);

    expect(created).toMatchObject(NEW_USER);
    await expect(users.findByEmail(NEW_USER.email)).resolves.toEqual(created);
    await expect(users.findById(created.id)).resolves.toEqual(created);
  });

  it('returns null for an unknown email or ID', async () => {
    await expect(users.findByEmail('nobody@example.com')).resolves.toBeNull();
    await expect(users.findById(UNKNOWN_ID)).resolves.toBeNull();
  });

  it('refuses a second user with the same email (FR-002)', async () => {
    await users.create(NEW_USER);

    await expect(users.create(NEW_USER)).rejects.toThrow(EmailAlreadyRegisteredException);
  });
});
