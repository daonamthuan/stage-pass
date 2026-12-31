import { Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';

import { ERROR_MESSAGES } from '../common/errors/error-messages.js';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '../common/errors/problem.exception.js';
import { cutPage } from '../common/paging/page.js';
import { VALIDATION_MESSAGES } from '../common/validation/validation-messages.js';
import { PrismaService } from '../database/prisma.service.js';
import { EventsService } from '../events/events.service.js';
import type { PublishedEvent } from '../events/published-event.js';
import { type Prisma, SellingMode } from '../generated/prisma/client.js';
import type { HeldSeat, SeatLocation } from '../seats/seats.repository.js';
import { type SeatHold, SeatsService } from '../seats/seats.service.js';
import {
  type CustomerOrder,
  type OrderPage,
  toCustomerOrder,
  withPrices,
} from './customer-order.js';
import { OrdersRepository, type OrderWithSeats } from './orders.repository.js';
import type { CreateOrderRequest, ListOrdersQuery } from './orders.schemas.js';

/**
 * Set here because a database can have another default: with `REPEATABLE READ`, everyone who waited
 * for a seat that is gone would get a 500.
 */
const HOLD_ISOLATION = { isolationLevel: 'ReadCommitted' } as const;

function assertSeatsAllowed(
  { sellingMode, maxSeatsPerOrder }: PublishedEvent,
  seatIds: string[],
): void {
  if (sellingMode !== SellingMode.by_seat) {
    throw new BadRequestException([
      { field: 'seatIds', message: VALIDATION_MESSAGES.notSoldBySeat },
    ]);
  }
  if (seatIds.length > maxSeatsPerOrder) {
    throw new BadRequestException([
      { field: 'seatIds', message: VALIDATION_MESSAGES.atMostSeats(maxSeatsPerOrder) },
    ]);
  }
}

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventsService: EventsService,
    private readonly seatsService: SeatsService,
    private readonly ordersRepo: OrdersRepository,
    private readonly logger: PinoLogger,
  ) {}

  async hold(customerId: string, { eventId, seatIds }: CreateOrderRequest): Promise<CustomerOrder> {
    const event = await this.eventsService.getPublished(eventId);
    assertSeatsAllowed(event, seatIds);
    await this.assertNotStarted(this.prisma, event);
    // Use only `tx` in here: when 10 holds each wait for one more connection, all of them fail.
    const held = await this.prisma.$transaction(async (tx) => {
      const seats = await this.holdSeats(tx, event, { eventId, seatIds, customerId });
      const order = await this.ordersRepo.createHeld(tx, { customerId, eventId, seats });
      // The event may have started while waiting for the seat.
      await this.assertNotStarted(tx, event);
      return toCustomerOrder(order, seats);
    }, HOLD_ISOLATION);
    this.logger.info(
      { orderId: held.id, oldStatus: 'pending', newStatus: held.status },
      'Order changed',
    );
    return held;
  }

  async listOwn(customerId: string, { limit, cursor }: ListOrdersQuery): Promise<OrderPage> {
    const found = await this.ordersRepo.findOwnPage(customerId, limit + 1, cursor);
    const { items, nextCursor } = cutPage(found, limit, ({ createdAt }) => createdAt);
    const locations = await this.findLocations(items);
    return {
      items: items.map((order) => toCustomerOrder(order, withPrices(locations, order.seats))),
      nextCursor,
    };
  }

  async getOwn(customerId: string, orderId: string): Promise<CustomerOrder> {
    const order = await this.ordersRepo.findOwn(customerId, orderId);
    if (order === null) {
      throw new NotFoundException();
    }
    const locations = await this.findLocations([order]);
    return toCustomerOrder(order, withPrices(locations, order.seats));
  }

  private async findLocations(orders: OrderWithSeats[]): Promise<SeatLocation[]> {
    return this.seatsService.findLocations(
      orders.flatMap(({ seats }) => seats.map(({ seatId }) => seatId)),
    );
  }

  /** Seat taken and event already started: report the start. */
  private async holdSeats(
    tx: Prisma.TransactionClient,
    event: PublishedEvent,
    hold: SeatHold,
  ): Promise<HeldSeat[]> {
    try {
      return await this.seatsService.hold(tx, hold);
    } catch (error) {
      if (error instanceof ConflictException) {
        await this.assertNotStarted(tx, event);
      }
      throw error;
    }
  }

  private async assertNotStarted(
    client: Prisma.TransactionClient,
    { startsAt }: PublishedEvent,
  ): Promise<void> {
    if (await this.ordersRepo.hasPassed(client, startsAt)) {
      throw new ConflictException(ERROR_MESSAGES.eventAlreadyStarted, 'EVENT_ALREADY_STARTED');
    }
  }
}
