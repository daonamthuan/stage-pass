import type { components } from '@stagepass/contracts';

import type { User } from '../generated/prisma/client.js';

export type UserAccount = components['schemas']['UserAccount'];

export function toUserAccount({ id, email, role }: User): UserAccount {
  return { id, email, role };
}
