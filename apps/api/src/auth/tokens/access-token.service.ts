import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { z } from 'zod';

import { CLOCK, type Clock } from '../../common/clock.js';
import { ROLES } from '../../users/role.js';
import type { AuthenticatedUser } from '../access/authenticated-user.js';

const ACCESS_TOKEN_TTL_S = 15 * 60;
const ALGORITHM = 'HS256';
const ISSUER = 'stagepass-api';
const AUDIENCE = 'stagepass-api';

const claimsSchema = z.object({
  sub: z.uuid(),
  role: z.enum(ROLES),
  sid: z.uuid(),
  exp: z.number(),
});

export interface SignedAccessToken {
  token: string;
  expiresAt: Date;
}

@Injectable()
export class AccessTokenService {
  constructor(
    private readonly jwt: JwtService,
    @Inject(CLOCK) private readonly now: Clock,
  ) {}

  async sign(user: AuthenticatedUser): Promise<SignedAccessToken> {
    const issuedAt = this.nowInSeconds();
    const token = await this.jwt.signAsync(
      { sub: user.userId, role: user.role, sid: user.sessionId, iat: issuedAt },
      {
        algorithm: ALGORITHM,
        expiresIn: ACCESS_TOKEN_TTL_S,
        issuer: ISSUER,
        audience: AUDIENCE,
      },
    );
    return { token, expiresAt: new Date((issuedAt + ACCESS_TOKEN_TTL_S) * 1000) };
  }

  async verify(token: string): Promise<AuthenticatedUser | undefined> {
    const claims = claimsSchema.safeParse(await this.verifiedPayload(token));
    if (!claims.success) {
      return undefined;
    }
    const { sub, role, sid } = claims.data;
    return { userId: sub, role, sessionId: sid };
  }

  private async verifiedPayload(token: string): Promise<unknown> {
    try {
      return await this.jwt.verifyAsync(token, {
        algorithms: [ALGORITHM],
        issuer: ISSUER,
        audience: AUDIENCE,
        clockTimestamp: this.nowInSeconds(),
      });
    } catch {
      // Not only JsonWebTokenError: a payload that is not JSON throws a SyntaxError.
      return undefined;
    }
  }

  private nowInSeconds(): number {
    return Math.floor(this.now().getTime() / 1000);
  }
}
