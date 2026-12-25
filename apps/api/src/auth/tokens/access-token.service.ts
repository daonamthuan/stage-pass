import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { z } from 'zod';

import type { AuthenticatedUser } from '../../common/access/authenticated-user.js';
import { Role } from '../../generated/prisma/client.js';

const ACCESS_TOKEN_TTL_S = 15 * 60;
const ALGORITHM = 'HS256';
const ISSUER = 'stagepass-api';
const AUDIENCE = 'stagepass-api';

const claimsSchema = z.object({
  sub: z.guid(),
  role: z.enum(Role),
  sid: z.guid(),
  exp: z.number(),
});

export interface AccessToken {
  token: string;
  expiresAt: Date;
}

@Injectable()
export class AccessTokenService {
  constructor(private readonly jwt: JwtService) {}

  async sign({ userId, role, sessionId }: AuthenticatedUser): Promise<AccessToken> {
    const issuedAt = Math.floor(Date.now() / 1000);
    const token = await this.jwt.signAsync(
      { sub: userId, role, sid: sessionId, iat: issuedAt },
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
      });
    } catch {
      // Not only JsonWebTokenError: a payload that is no JSON throws a SyntaxError.
      return undefined;
    }
  }
}
