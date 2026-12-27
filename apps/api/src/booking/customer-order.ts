import type { components } from '@stagepass/contracts';

import { toMoney } from '../common/money.js';
import type { Order } from '../generated/prisma/client.js';
import type { HeldSeat } from '../seats/seats.repository.js';

export type CustomerOrder = components['schemas']['CustomerOrder'];
type CustomerOrderSeat = components['schemas']['CustomerOrderSeat'];
type ShownOrder = Pick<Order, 'id' | 'eventId' | 'status' | 'createdAt'>;

export function toCustomerOrder(order: ShownOrder, seats: HeldSeat[]): CustomerOrder {
  const { id, eventId, status, createdAt } = order;
  return {
    id,
    eventId,
    status,
    createdAt: createdAt.toISOString(),
    seats: seats.map(toCustomerOrderSeat),
  };
}

function toCustomerOrderSeat({ id, sectionName, row, number, price }: HeldSeat): CustomerOrderSeat {
  return {
    seatId: id,
    sectionName,
    ...(row !== null && number !== null && { row, number }),
    price: toMoney(price),
  };
}
