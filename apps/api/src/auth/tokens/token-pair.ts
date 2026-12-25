import type { components } from '@stagepass/contracts';

import type { StartedSession } from '../sessions/sessions.repository.js';
import type { AccessToken } from './access-token.service.js';

export type TokenPair = components['schemas']['TokenPair'];

export function toTokenPair(accessToken: AccessToken, session: StartedSession): TokenPair {
  return {
    tokenType: 'Bearer',
    accessToken: accessToken.token,
    accessTokenExpiresAt: accessToken.expiresAt.toISOString(),
    refreshToken: session.refreshToken,
    sessionExpiresAt: session.expiresAt.toISOString(),
  };
}
