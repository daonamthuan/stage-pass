import type { components } from '@stagepass/contracts';
import { z } from 'zod';

import { ROLES } from './role.js';

export const RoleChangeRequestSchema = z.strictObject({
  role: z.enum(ROLES, { error: `must be one of ${ROLES.join(', ')}` }),
}) satisfies z.ZodType<components['schemas']['RoleChangeRequest']>;

export type RoleChangeRequest = z.output<typeof RoleChangeRequestSchema>;

export const RoleChangeParamsSchema = z.object({
  userId: z.uuid({ error: 'must be a UUID' }),
});

export type RoleChangeParams = z.output<typeof RoleChangeParamsSchema>;
