import { Inject, Injectable } from '@nestjs/common';

import { CLOCK, type Clock } from '../../common/clock.js';
import { PrismaService } from '../../database/prisma.service.js';
import type { Prisma, Session, SessionRevokedReason } from '../../generated/prisma/client.js';
import type { Role } from '../../users/role.js';
import { digestRefreshToken, generateRefreshToken } from './refresh-token.js';

const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface IssuedSession {
  sessionId: string;
  expiresAt: Date;
  refreshToken: string;
}

export interface SessionOwner {
  userId: string;
  sessionId: string;
}

export interface SessionUser {
  userId: string;
  role: Role;
}

/** `inactive`: the token is unknown, or its session is revoked or expired. */
export type Rotation =
  | { outcome: 'rotated'; user: SessionUser; session: IssuedSession }
  | { outcome: 'reused'; owner: SessionOwner }
  | { outcome: 'inactive' };

/**
 * Everything that changes a session takes this lock first, so a refresh and a logout never
 * interleave (research R3).
 */
async function lockSessionOf(
  tx: Prisma.TransactionClient,
  tokenDigest: string,
): Promise<Session | null> {
  const [locked] = await tx.$queryRaw<{ id: string }[]>`
    SELECT sessions.id
    FROM sessions
    JOIN refresh_tokens ON refresh_tokens.session_id = sessions.id
    WHERE refresh_tokens.token_digest = ${tokenDigest}
    FOR UPDATE OF sessions`;
  return locked === undefined ? null : tx.session.findUnique({ where: { id: locked.id } });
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

  /** Exchanges the token for its successor. A token that was already used ends its session. */
  async rotate(presentedToken: string): Promise<Rotation> {
    const tokenDigest = digestRefreshToken(presentedToken);
    return this.prisma.$transaction(async (tx) => {
      const session = await lockSessionOf(tx, tokenDigest);
      if (session === null || !this.isActive(session)) {
        return { outcome: 'inactive' };
      }
      const { id: sessionId, userId, expiresAt } = session;
      const { count } = await tx.refreshToken.updateMany({
        where: { tokenDigest, usedAt: null },
        data: { usedAt: this.now() },
      });
      if (count === 0) {
        await this.revoke(tx, sessionId, 'token_reuse');
        return { outcome: 'reused', owner: { userId, sessionId } };
      }
      const refreshToken = generateRefreshToken();
      await tx.refreshToken.create({
        data: { sessionId, tokenDigest: digestRefreshToken(refreshToken) },
      });
      // Read inside the transaction: if it fails, the presented token stays unused.
      const { role } = await tx.user.findUniqueOrThrow({ where: { id: userId } });
      return {
        outcome: 'rotated',
        user: { userId, role },
        session: { sessionId, expiresAt, refreshToken },
      };
    });
  }

  /** Accepts a used token too. Returns `null` when there was no active session to end. */
  async revokeByToken(token: string, reason: SessionRevokedReason): Promise<SessionOwner | null> {
    return this.prisma.$transaction(async (tx) => {
      const session = await lockSessionOf(tx, digestRefreshToken(token));
      if (session === null || !this.isActive(session)) {
        return null;
      }
      await this.revoke(tx, session.id, reason);
      return { userId: session.userId, sessionId: session.id };
    });
  }

  private isActive({ revokedAt, expiresAt }: Session): boolean {
    return revokedAt === null && expiresAt > this.now();
  }

  private async revoke(
    tx: Prisma.TransactionClient,
    sessionId: string,
    revokedReason: SessionRevokedReason,
  ): Promise<void> {
    await tx.session.update({
      where: { id: sessionId },
      data: { revokedAt: this.now(), revokedReason },
    });
  }
}
