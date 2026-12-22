import { Inject, Injectable } from '@nestjs/common';

import { CLOCK, type Clock } from '../../common/clock.js';
import { PrismaService } from '../../database/prisma.service.js';
import { digestRefreshToken, generateRefreshToken } from './refresh-token.js';

const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface IssuedSession {
  sessionId: string;
  expiresAt: Date;
  refreshToken: string;
}

@Injectable()
export class SessionsRepository {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(CLOCK) private readonly now: Clock,
  ) {}

  async startSession(userId: string): Promise<IssuedSession> {
    const refreshToken = generateRefreshToken();
    const createdAt = this.now();
    const expiresAt = new Date(createdAt.getTime() + SESSION_MAX_AGE_MS);
    // Prisma runs a nested create in one transaction.
    const session = await this.prisma.session.create({
      data: {
        userId,
        createdAt,
        expiresAt,
        refreshTokens: { create: { tokenDigest: digestRefreshToken(refreshToken) } },
      },
    });
    return { sessionId: session.id, expiresAt, refreshToken };
  }
}
