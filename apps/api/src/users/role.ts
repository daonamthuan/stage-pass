import type { components } from '@stagepass/contracts';

export type Role = components['schemas']['Role'];

export const ROLES = ['customer', 'organizer', 'admin'] as const satisfies readonly Role[];
