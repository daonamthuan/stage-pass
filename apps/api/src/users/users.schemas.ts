import type { components } from '@stagepass/contracts';
import { z } from 'zod';

import { Role } from '../generated/prisma/client.js';

export const ChangeRoleParamsSchema = z.object({ userId: z.guid() }).strict();
export type ChangeRoleParams = z.infer<typeof ChangeRoleParamsSchema>;

export const ChangeRoleRequestSchema = z.strictObject({
  role: z.enum(Role),
}) satisfies z.ZodType<components['schemas']['ChangeRoleRequest']>;
export type ChangeRoleRequest = z.infer<typeof ChangeRoleRequestSchema>;
