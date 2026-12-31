import { Injectable } from '@nestjs/common';

import { type Order, OrderStatus, type Prisma } from '../generated/prisma/client.js';
import type { HeldSeat } from '../seats/seats.repository.js';

export interface NewOrder {
  customerId: string;
  eventId: string;
  seats: HeldSeat[];
}

@Injectable()
export class OrdersRepository {
  /** `now()` = start of the transaction, `clock_timestamp()` = right now. */
  async hasPassed(client: Prisma.TransactionClient, moment: string): Promise<boolean> {
    const [answer] = await client.$queryRaw<[{ hasPassed: boolean }]>`
      SELECT clock_timestamp() >= ${moment}::timestamptz AS "hasPassed"`;
    return answer.hasPassed;
  }

  async createHeld(
    tx: Prisma.TransactionClient,
    { customerId, eventId, seats }: NewOrder,
  ): Promise<Order> {
    return tx.order.create({
      data: {
        customerId,
        eventId,
        status: OrderStatus.held,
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
