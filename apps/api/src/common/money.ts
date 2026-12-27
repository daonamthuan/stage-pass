import type { components } from '@stagepass/contracts';

export type Money = components['schemas']['Money'];

export function toMoney(amount: number): Money {
  return { amount, currency: 'VND' };
}
