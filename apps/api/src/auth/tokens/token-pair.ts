import type { components } from '@stagepass/contracts';

import type { IssuedSession } from '../sessions/sessions.repository.js';
import type { SignedAccessToken } from './access-token.service.js';

export type TokenPair = components['schemas']['TokenPair'];

export function toTokenPair(accessToken: SignedAccessToken, session: IssuedSession): TokenPair {
  return {
    tokenType: 'Bearer',
    accessToken: accessToken.token,
    accessTokenExpiresAt: accessToken.expiresAt.toISOString(),
    refreshToken: session.refreshToken,
    sessionExpiresAt: session.expiresAt.toISOString(),
  };
}
