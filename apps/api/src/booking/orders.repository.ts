import { Injectable } from '@nestjs/common';

import type { PageCursor } from '../common/paging/page-cursor.js';
import { PrismaService } from '../database/prisma.service.js';
import {
  type Order,
  type OrderSeat,
  OrderStatus,
  type Prisma,
} from '../generated/prisma/client.js';
import type { HeldSeat } from '../seats/seats.repository.js';

export interface NewOrder {
  customerId: string;
  eventId: string;
  seats: HeldSeat[];
}

export type OrderWithSeats = Order & { seats: OrderSeat[] };

function madeBefore({ time, id }: PageCursor): Prisma.OrderWhereInput {
  return {
    createdAt: { lte: time },
    OR: [{ createdAt: { lt: time } }, { id: { lt: id } }],
  };
}

@Injectable()
export class OrdersRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findOwnPage(
    customerId: string,
    count: number,
    cursor?: PageCursor,
  ): Promise<OrderWithSeats[]> {
    return this.prisma.order.findMany({
      where: { customerId, ...(cursor !== undefined && madeBefore(cursor)) },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: count,
      include: { seats: true },
    });
  }

  async findOwn(customerId: string, id: string): Promise<OrderWithSeats | null> {
    return this.prisma.order.findUnique({ where: { id, customerId }, include: { seats: true } });
  }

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
