import { Injectable } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service.js';
import { digestRefreshToken, generateRefreshToken } from './refresh-token.js';

const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface StartedSession {
  sessionId: string;
  expiresAt: Date;
  refreshToken: string;
}

@Injectable()
export class SessionsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async start(userId: string): Promise<StartedSession> {
    const refreshToken = generateRefreshToken();
    const createdAt = new Date();
    const expiresAt = new Date(createdAt.getTime() + SESSION_MAX_AGE_MS);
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
