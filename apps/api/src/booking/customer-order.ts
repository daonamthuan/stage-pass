import type { components } from '@stagepass/contracts';

import { toMoney } from '../common/money.js';
import type { Order, OrderSeat } from '../generated/prisma/client.js';
import type { HeldSeat, SeatLocation } from '../seats/seats.repository.js';

export type CustomerOrder = components['schemas']['CustomerOrder'];
export type OrderPage = components['schemas']['OrderPage'];
type CustomerOrderSeat = components['schemas']['CustomerOrderSeat'];
type ShownOrder = Pick<Order, 'id' | 'eventId' | 'status' | 'createdAt'>;

/** One seat can be in several orders, each with a price of its own. */
export function withPrices(
  locations: SeatLocation[],
  orderSeats: Pick<OrderSeat, 'seatId' | 'price'>[],
): HeldSeat[] {
  const prices = new Map(orderSeats.map(({ seatId, price }) => [seatId, price]));
  return locations.flatMap((location) => {
    const price = prices.get(location.id);
    return price === undefined ? [] : [{ ...location, price }];
  });
}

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
