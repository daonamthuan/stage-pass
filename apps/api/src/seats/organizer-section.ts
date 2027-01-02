import type { components } from '@stagepass/contracts';

import { toMoney } from '../common/money.js';
import type { Section } from '../generated/prisma/client.js';

export type OrganizerSection = components['schemas']['OrganizerSection'];

export function toOrganizerSection(section: Section, seatCount: number): OrganizerSection {
  const { id, name, price, seatingType } = section;
  return { id, name, price: toMoney(price), seatingType, seatCount };
}
