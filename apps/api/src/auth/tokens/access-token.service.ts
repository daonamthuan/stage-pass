import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

import type { Role } from '../../generated/prisma/client.js';

const ACCESS_TOKEN_TTL_S = 15 * 60;
const ALGORITHM = 'HS256';
const ISSUER = 'stagepass-api';
const AUDIENCE = 'stagepass-api';

export interface AccessTokenSubject {
  userId: string;
  role: Role;
  sessionId: string;
}

export interface AccessToken {
  token: string;
  expiresAt: Date;
}

@Injectable()
export class AccessTokenService {
  constructor(private readonly jwt: JwtService) {}

  async sign({ userId, role, sessionId }: AccessTokenSubject): Promise<AccessToken> {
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
}
