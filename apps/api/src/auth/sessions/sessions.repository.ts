import { Injectable } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service.js';
import type { Role, Session } from '../../generated/prisma/client.js';
import { digestRefreshToken, generateRefreshToken } from './refresh-token.js';

const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/** With `REPEATABLE READ`, a second use at the same time gets a 500 and the session stays open. */
const REFRESH_ISOLATION = { isolationLevel: 'ReadCommitted' } as const;

export interface StartedSession {
  sessionId: string;
  expiresAt: Date;
  refreshToken: string;
}

export enum RefreshOutcome {
  Refreshed,
  SessionEnded,
  Refused,
}

export type RefreshResult =
  | { outcome: RefreshOutcome.Refreshed; userId: string; role: Role; session: StartedSession }
  | { outcome: RefreshOutcome.SessionEnded; userId: string; sessionId: string }
  | { outcome: RefreshOutcome.Refused };

function isOpen({ revokedAt, expiresAt }: Session, now: Date): boolean {
  return revokedAt === null && expiresAt > now;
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
        createdBy: userId,
        updatedBy: userId,
        refreshTokens: {
          create: {
            tokenDigest: digestRefreshToken(refreshToken),
            createdBy: userId,
            updatedBy: userId,
          },
        },
      },
    });
    return { sessionId: session.id, expiresAt, refreshToken };
  }

  /** Returns a refusal instead of throwing it: an exception would undo the end of the session. */
  async refresh(sentToken: string): Promise<RefreshResult> {
    return this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const found = await tx.refreshToken.findUnique({
        where: { tokenDigest: digestRefreshToken(sentToken) },
        include: { session: { include: { user: { select: { role: true } } } } },
      });
      if (found === null || !isOpen(found.session, now)) {
        return { outcome: RefreshOutcome.Refused };
      }
      const { id: sessionId, userId, expiresAt, user } = found.session;
      const { count: marked } = await tx.refreshToken.updateMany({
        // Not redundant: of several requests at the same moment, this lets only one through.
        where: { id: found.id, usedAt: null },
        data: { usedAt: now, updatedBy: userId },
      });
      if (marked === 0) {
        const { count: ended } = await tx.session.updateMany({
          where: { id: sessionId, revokedAt: null },
          data: { revokedAt: now, updatedBy: userId },
        });
        return ended === 0
          ? { outcome: RefreshOutcome.Refused }
          : { outcome: RefreshOutcome.SessionEnded, userId, sessionId };
      }
      const refreshToken = generateRefreshToken();
      await tx.refreshToken.create({
        data: {
          sessionId,
          tokenDigest: digestRefreshToken(refreshToken),
          createdBy: userId,
          updatedBy: userId,
        },
      });
      const session = { sessionId, expiresAt, refreshToken };
      return { outcome: RefreshOutcome.Refreshed, userId, role: user.role, session };
    }, REFRESH_ISOLATION);
  }
}
