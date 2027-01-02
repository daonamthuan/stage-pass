import type { Server } from 'node:http';

import type { INestApplication } from '@nestjs/common';
import type { components } from '@stagepass/contracts';
import request, { type Response } from 'supertest';

import { PrismaService } from '../../src/database/prisma.service.js';
import type { Order, Seat } from '../../src/generated/prisma/client.js';
import { startApp } from '../support/app.js';
import {
  type Caller,
  callerWithRole,
  createCaller,
  createOrder,
  sendOrder,
} from '../support/booking.js';
import { startDatabase, type TestDatabase } from '../support/database.js';
import { createEvent, daysFromNow } from '../support/events.js';
import { expectProblem } from '../support/problem.js';
import { createSeatedSection, createStandingSection } from '../support/seats.js';

type CustomerOrder = components['schemas']['CustomerOrder'];
type OrderPage = components['schemas']['OrderPage'];

const UNKNOWN_ID = '6f1f0c5e-0b1c-4c55-9b6e-2f3d1f0a7c11';
const INVALID = { status: 400, code: 'VALIDATION_FAILED' };
const NOT_FOUND = { status: 404, code: 'NOT_FOUND' };
const UNAUTHORIZED = { status: 401, code: 'UNAUTHORIZED' };
const YEAR_ZERO = Buffer.from(`0000-01-01T00:00:00.000Z/${UNKNOWN_ID}`).toString('base64url');

function newestFirst(orders: Order[]): string[] {
  return [...orders]
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || (a.id > b.id ? -1 : 1))
    .map(({ id }) => id);
}

describe('seeing your orders (US-30)', () => {
  const answers: { userId: string; text: string }[] = [];
  let database: TestDatabase;
  let app: INestApplication<Server>;
  let prisma: PrismaService;

  beforeAll(async () => {
    database = await startDatabase();
    ({ app } = await startApp({ databaseUrl: database.url }));
    prisma = app.get(PrismaService, { strict: false });
  });

  afterAll(async () => {
    await app.close();
    await database.stop();
  });

  async function get(path: string, { userId, accessToken }: Caller): Promise<Response> {
    const response = await request(app.getHttpServer())
      .get(path)
      .auth(accessToken, { type: 'bearer' });
    answers.push({ userId, text: response.text });
    return response;
  }

  async function getPage(caller: Caller, query = ''): Promise<OrderPage> {
    const response = await get(`/orders${query}`, caller);
    expect(response.status).toBe(200);
    return response.body as OrderPage;
  }

  async function goThroughPages(
    caller: Caller,
    limit: number,
    betweenPages?: () => Promise<unknown>,
  ): Promise<string[][]> {
    let page = await getPage(caller, `?limit=${String(limit)}`);
    const pages = [page];
    await betweenPages?.();
    while (page.nextCursor !== null) {
      page = await getPage(caller, `?limit=${String(limit)}&cursor=${page.nextCursor}`);
      pages.push(page);
    }
    return pages.map(({ items }) => items.map(({ id }) => id));
  }

  async function createOrders(customer: Caller, times: Date[]): Promise<Order[]> {
    const { id: eventId } = await createEvent(prisma);
    const { seats } = await createSeatedSection(prisma, { eventId, rows: [times.length] });
    const orders: Order[] = [];
    for (const [index, createdAt] of times.entries()) {
      const seatId = seats[index]?.id ?? '';
      orders.push(
        await createOrder(prisma, {
          customerId: customer.userId,
          eventId,
          createdAt,
          seats: [{ seatId, price: 500_000 }],
        }),
      );
    }
    return orders;
  }

  async function createOneOrder(customer: Caller): Promise<Order> {
    const [order] = (await createOrders(customer, [new Date()])) as [Order];
    return order;
  }

  it('AC-30.1, AC-30.4: shows an order exactly like the answer to the hold', async () => {
    const ana = await createCaller(app);
    const { id: eventId } = await createEvent(prisma, { maxSeatsPerOrder: 4 });
    const rows = Array.from({ length: 27 }, () => 2);
    const stalls = await createSeatedSection(prisma, { eventId, name: 'Stalls', price: 900, rows });
    const box = await createSeatedSection(prisma, { eventId, name: 'Box', price: 1500, rows: [1] });
    const [rowZ, , rowAaFirst, rowAaSecond] = stalls.seats.slice(-4) as [Seat, Seat, Seat, Seat];
    const seatIds = [rowAaSecond, rowZ, ...box.seats, rowAaFirst].map(({ id }) => id);

    const held = await sendOrder(app, { eventId, seatIds }, ana.accessToken);
    const { items, nextCursor } = await getPage(ana);
    const { id } = held.body as CustomerOrder;
    const one = await get(`/orders/${id}`, ana);
    const oneInUpperCase = await get(`/orders/${id.toUpperCase()}`, ana);

    expect(held.status).toBe(201);
    expect(items).toEqual([held.body]);
    expect(nextCursor).toBeNull();
    expect(one.status).toBe(200);
    expect(one.body).toEqual(held.body);
    expect(oneInUpperCase.body).toEqual(held.body);
  });

  it('AC-30.1: lists orders of every status and event with the price of each hold, the newest first', async () => {
    const ana = await createCaller(app);
    const ben = await createCaller(app);
    const started = await createEvent(prisma, { startsAt: daysFromNow(-1) });
    const upcoming = await createEvent(prisma);
    const old = await createSeatedSection(prisma, { eventId: started.id, rows: [1] });
    const stalls = await createSeatedSection(prisma, { eventId: upcoming.id, rows: [2] });
    const [oldSeat] = old.seats as [Seat];
    const [seat, otherSeat] = stalls.seats as [Seat, Seat];
    const customerId = ana.userId;
    const cancelled = await createOrder(prisma, {
      customerId,
      eventId: upcoming.id,
      status: 'cancelled',
      createdAt: daysFromNow(-2),
      seats: [{ seatId: seat.id, price: 111 }],
    });
    const heldAgain = await createOrder(prisma, {
      customerId,
      eventId: upcoming.id,
      createdAt: daysFromNow(-1),
      seats: [{ seatId: seat.id, price: 222 }],
    });
    const forStarted = await createOrder(prisma, {
      customerId,
      eventId: started.id,
      createdAt: daysFromNow(-3),
      seats: [{ seatId: oldSeat.id, price: 333 }],
    });
    await createOrder(prisma, {
      customerId: ben.userId,
      eventId: upcoming.id,
      seats: [{ seatId: otherSeat.id, price: 444 }],
    });

    const { items } = await getPage(ana);

    const place = { sectionName: 'Stalls', row: 'A', number: 1 };
    const shown = ({ id, eventId, status, createdAt }: Order): object => ({
      id,
      eventId,
      status,
      createdAt: createdAt.toISOString(),
    });
    expect(items).toEqual([
      {
        ...shown(heldAgain),
        seats: [{ ...place, seatId: seat.id, price: { amount: 222, currency: 'VND' } }],
      },
      {
        ...shown(cancelled),
        seats: [{ ...place, seatId: seat.id, price: { amount: 111, currency: 'VND' } }],
      },
      {
        ...shown(forStarted),
        seats: [{ ...place, seatId: oldSeat.id, price: { amount: 333, currency: 'VND' } }],
      },
    ]);
  });

  it('AC-30.1: shows standing places without a row and a number, always in the same order', async () => {
    const ana = await createCaller(app);
    const { id: eventId } = await createEvent(prisma, { sellingMode: 'by_section' });
    const pit = await createStandingSection(prisma, { eventId, name: 'Pit', places: 5 });
    const seatIds = pit.seats.map(({ id }) => id).sort();
    await createOrder(prisma, {
      customerId: ana.userId,
      eventId,
      seats: [...seatIds].reverse().map((seatId) => ({ seatId, price: 500 })),
    });

    const { items } = await getPage(ana);

    expect(items[0]?.seats).toEqual(
      seatIds.map((seatId) => ({
        seatId,
        sectionName: 'Pit',
        price: { amount: 500, currency: 'VND' },
      })),
    );
  });

  it('AC-30.1: answers with an empty list to someone without orders', async () => {
    const organizer = await createCaller(app, 'organizer');

    await expect(getPage(organizer)).resolves.toEqual({ items: [], nextCursor: null });
  });

  it('AC-30.2: every page size leads through all orders once and in order', async () => {
    const ana = await createCaller(app);
    const sameMoment = daysFromNow(-2);
    const orders = await createOrders(ana, [
      daysFromNow(-3),
      ...Array<Date>(4).fill(sameMoment),
      daysFromNow(-1),
      daysFromNow(-4),
    ]);

    for (let limit = 1; limit <= orders.length; limit += 1) {
      const pages = await goThroughPages(ana, limit);

      expect(pages.flat()).toEqual(newestFirst(orders));
      expect(pages).toHaveLength(Math.ceil(orders.length / limit));
    }
  });

  it('AC-30.2: an order that is made in between disturbs none of the others', async () => {
    const ana = await createCaller(app);
    const orders = await createOrders(ana, [-1, -2, -3, -4].map(daysFromNow));

    const pages = await goThroughPages(ana, 2, async () => createOneOrder(ana));

    expect(pages.flat()).toEqual(newestFirst(orders));
  });

  it('AC-30.2: a page holds 20 orders by default', async () => {
    const ana = await createCaller(app);
    await createOrders(ana, Array<Date>(21).fill(new Date()));

    const { items, nextCursor } = await getPage(ana);

    expect(items).toHaveLength(20);
    expect(nextCursor).not.toBeNull();
  });

  it('AC-30.2: with a cursor from another list, only the own orders come', async () => {
    const ana = await createCaller(app);
    const ben = await createCaller(app);
    const [, older] = (await createOrders(ana, [-1, -5].map(daysFromNow))) as [Order, Order];
    await createOrders(ben, [-2, -3].map(daysFromNow));
    await createEvent(prisma);
    await createEvent(prisma);
    const { nextCursor: cursorOfBen } = await getPage(ben, '?limit=1');
    const events = await request(app.getHttpServer()).get('/events?limit=1').expect(200);
    const { nextCursor: cursorOfEvents } = events.body as components['schemas']['EventPage'];

    const fromBen = await getPage(ana, `?cursor=${String(cursorOfBen)}`);
    const fromEvents = await getPage(ana, `?cursor=${String(cursorOfEvents)}`);

    expect(fromBen.items.map(({ id }) => id)).toEqual([older.id]);
    expect(fromEvents.items).toHaveLength(2);
  });

  it.each([
    ['a page of 0', '?limit=0', ['limit']],
    ['a page of 101', '?limit=101', ['limit']],
    ['a cursor that is none', '?cursor=page-two', ['cursor']],
    ['a cursor with the year 0', `?cursor=${YEAR_ZERO}`, ['cursor']],
    ['the ID of a customer', `?customerId=${UNKNOWN_ID}`, ['customerId']],
    [
      'three mistakes at once',
      `?limit=101&cursor=page-two&customerId=${UNKNOWN_ID}`,
      ['cursor', 'customerId', 'limit'],
    ],
    ['a text that is no ID', '/abc', ['orderId']],
  ])('AC-30.3: refuses %s and names each wrong parameter', async (_case, path, fields) => {
    const ana = await createCaller(app);

    const { errors } = expectProblem(await get(`/orders${path}`, ana), INVALID);

    expect(errors?.map(({ field }) => field).sort()).toEqual(fields);
    for (const { message } of errors ?? []) {
      expect(message).not.toMatch(/101|page-two|abc/);
      expect(message).not.toContain(UNKNOWN_ID);
      expect(message).not.toContain(YEAR_ZERO);
    }
  });

  it('AC-30.4: answers the order of someone else like one that does not exist', async () => {
    const ana = await createCaller(app);
    const order = await createOneOrder(ana);
    const organizer = await createCaller(app, 'organizer');
    await prisma.event.update({
      where: { id: order.eventId },
      data: { organizerId: organizer.userId, updatedBy: organizer.userId },
    });

    for (const caller of [await createCaller(app), await createCaller(app, 'admin'), organizer]) {
      const forOther = expectProblem(await get(`/orders/${order.id}`, caller), NOT_FOUND);
      const forUnknown = expectProblem(await get(`/orders/${UNKNOWN_ID}`, caller), NOT_FOUND);

      expect({ ...forOther, correlationId: '' }).toEqual({ ...forUnknown, correlationId: '' });
    }
  });

  it.each(['organizer', 'admin'] as const)(
    'AC-30.5: shows the orders of a customer who is an %s now',
    async (role) => {
      const ana = await createCaller(app);
      const { id } = await createOneOrder(ana);
      const before = await getPage(ana);
      const promoted = await callerWithRole(app, ana.userId, role);

      const after = await getPage(promoted);
      const one = await get(`/orders/${id}`, promoted);

      expect(after.items.map((order) => order.id)).toEqual([id]);
      expect(after).toEqual(before);
      expect(one.status).toBe(200);
      expect(one.body).toEqual(before.items[0]);
    },
  );

  it.each(['/orders', '/orders?limit=0', `/orders/${UNKNOWN_ID}`, '/orders/abc'])(
    'AC-30.5: refuses GET %s without a valid access token',
    async (path) => {
      const withoutToken = await request(app.getHttpServer()).get(path);
      const withBrokenToken = await request(app.getHttpServer())
        .get(path)
        .auth('broken', { type: 'bearer' });

      expectProblem(withoutToken, UNAUTHORIZED);
      expectProblem(withBrokenToken, UNAUTHORIZED);
    },
  );

  // Last on purpose: checks every answer above.
  it('AC-30.1, AC-30.4: no answer of this file holds an order of someone else', async () => {
    const orders = await prisma.order.findMany({ select: { id: true, customerId: true } });

    expect(orders.length).toBeGreaterThan(30);
    expect(answers.length).toBeGreaterThan(30);
    for (const { userId, text } of answers) {
      const foreign = orders.filter(({ customerId }) => customerId !== userId);
      expect(foreign.filter(({ id }) => text.includes(id))).toEqual([]);
    }
  });
});
