import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';

import type { INestApplication } from '@nestjs/common';

import { AccessTokenService } from '../../src/auth/tokens/access-token.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import type { Role } from '../../src/generated/prisma/client.js';
import { TEST_USER_ID } from './database.js';

export interface Caller {
  userId: string;
  accessToken: string;
}

export async function createCaller(
  app: INestApplication<Server>,
  role: Role = 'customer',
): Promise<Caller> {
  const { id: userId } = await app.get(PrismaService, { strict: false }).user.create({
    data: {
      email: `${randomUUID()}@example.com`,
      password: 'nobody-logs-in',
      role,
      createdBy: TEST_USER_ID,
      updatedBy: TEST_USER_ID,
    },
  });
  const { token } = await app
    .get(AccessTokenService, { strict: false })
    .sign({ userId, role, sessionId: randomUUID() });
  return { userId, accessToken: token };
}
