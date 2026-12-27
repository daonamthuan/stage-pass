import { Injectable } from '@nestjs/common';

import type { Order, Prisma } from '../generated/prisma/client.js';
import type { HeldSeat } from '../seats/seats.repository.js';

export interface NewOrder {
  customerId: string;
  eventId: string;
  seats: HeldSeat[];
}

@Injectable()
export class OrdersRepository {
  async createHeld(
    tx: Prisma.TransactionClient,
    { customerId, eventId, seats }: NewOrder,
  ): Promise<Order> {
    return tx.order.create({
      data: {
        customerId,
        eventId,
        status: 'held',
        createdBy: customerId,
        updatedBy: customerId,
        seats: {
          create: seats.map(({ id, price }) => ({
            seatId: id,
            price,
            createdBy: customerId,
            updatedBy: customerId,
          })),
        },
      },
    });
  }
}
