import { Injectable } from '@nestjs/common';

import { BadRequestException } from '../common/errors/problem.exception.js';
import { VALIDATION_MESSAGES } from '../common/validation/validation-messages.js';
import { PrismaService } from '../database/prisma.service.js';
import { EventsService } from '../events/events.service.js';
import { SeatsService } from '../seats/seats.service.js';
import { type CustomerOrder, toCustomerOrder } from './customer-order.js';
import { OrdersRepository } from './orders.repository.js';
import type { CreateOrderRequest } from './orders.schemas.js';

/**
 * Set here because a database can have another default: with `REPEATABLE READ`, everyone who waited
 * for a seat that is gone would get a 500.
 */
const HOLD_ISOLATION = { isolationLevel: 'ReadCommitted' } as const;

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsService,
    private readonly seats: SeatsService,
    private readonly orders: OrdersRepository,
  ) {}

  async hold(customerId: string, { eventId, seatIds }: CreateOrderRequest): Promise<CustomerOrder> {
    const { sellingMode } = await this.events.getPublished(eventId);
    if (sellingMode !== 'by_seat') {
      throw new BadRequestException([
        { field: 'seatIds', message: VALIDATION_MESSAGES.notSoldBySeat },
      ]);
    }
    // Use only `tx` in here: when 10 holds each wait for one more connection, all of them fail.
    return this.prisma.$transaction(async (tx) => {
      const seats = await this.seats.hold(tx, { eventId, seatIds, customerId });
      const order = await this.orders.createHeld(tx, { customerId, eventId, seats });
      return toCustomerOrder(order, seats);
    }, HOLD_ISOLATION);
  }
}
