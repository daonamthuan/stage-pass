import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';

import type { INestApplication } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import type { components } from '@stagepass/contracts';
import request, { type Response } from 'supertest';

import { POOL_MAX, PrismaService } from '../../src/database/prisma.service.js';
import { type Order, PrismaClient, type Seat } from '../../src/generated/prisma/client.js';
import { SeatsService } from '../../src/seats/seats.service.js';
import { startApp } from '../support/app.js';
import { type Caller, createCaller } from '../support/booking.js';
import { startDatabase, TEST_USER_ID, type TestDatabase } from '../support/database.js';
import { createEvent } from '../support/events.js';
import { expectWaitingForLock } from '../support/locks.js';
import { expectProblem } from '../support/problem.js';
import { createSeatedSection, createStandingSection } from '../support/seats.js';

type CustomerOrder = components['schemas']['CustomerOrder'];
type SeatMap = components['schemas']['SeatMap'];

const UNKNOWN_ID = '6f1f0c5e-0b1c-4c55-9b6e-2f3d1f0a7c11';
const FORBIDDEN = { status: 403, code: 'FORBIDDEN' };
const INTERNAL_ERROR = { status: 500, code: 'INTERNAL_ERROR' };
const INVALID = { status: 400, code: 'VALIDATION_FAILED' };
const NOT_FOUND = { status: 404, code: 'NOT_FOUND' };
const SEAT_UNAVAILABLE = { status: 409, code: 'SEAT_UNAVAILABLE' };
const UNAUTHORIZED = { status: 401, code: 'UNAUTHORIZED' };
const CUSTOMERS = 100;
const PRICE = 900_000;

interface EventWithTwoSeats {
  eventId: string;
  first: Seat;
  second: Seat;
}

describe('POST /orders (US-26)', () => {
  const grantedOrders: CustomerOrder[] = [];
  const insertedOrderIds: string[] = [];
  let database: TestDatabase;
  let app: INestApplication<Server>;
  let prisma: PrismaService;
  let outsider: PrismaClient;
  let ana: Caller;

  beforeAll(async () => {
    database = await startDatabase();
    outsider = new PrismaClient({ adapter: new PrismaPg({ connectionString: database.url }) });
    // Without this default, no test would notice a hold that does not set its own isolation level.
    await outsider.$executeRaw`
      ALTER ROLE CURRENT_USER SET default_transaction_isolation = 'repeatable read'`;
    ({ app } = await startApp({ databaseUrl: database.url }));
    prisma = app.get(PrismaService, { strict: false });
    ana = await createCaller(app);
  });

  afterAll(async () => {
    await outsider.$disconnect();
    await app.close();
    await database.stop();
  });

  async function send(body: object, accessToken?: string): Promise<Response> {
    const call = request(app.getHttpServer()).post('/orders').send(body);
    const response = await (accessToken === undefined
      ? call
      : call.auth(accessToken, { type: 'bearer' }));
    if (response.status === 201) {
      grantedOrders.push(response.body as CustomerOrder);
    }
    return response;
  }

  async function hold(
    { sectionId, id }: Pick<Seat, 'sectionId' | 'id'>,
    { accessToken }: Caller,
  ): Promise<Response> {
    const { eventId } = await prisma.section.findUniqueOrThrow({ where: { id: sectionId } });
    return send({ eventId, seatIds: [id] }, accessToken);
  }

  async function createEventWithTwoSeats(
    event: Parameters<typeof createEvent>[1] = {},
  ): Promise<EventWithTwoSeats> {
    const { id: eventId } = await createEvent(prisma, event);
    const { seats } = await createSeatedSection(prisma, { eventId, price: PRICE, rows: [2] });
    const [first, second] = seats as [Seat, Seat];
    return { eventId, first, second };
  }

  async function insertOrder({ eventId, seat }: { eventId: string; seat: Seat }): Promise<Order> {
    const users = { createdBy: TEST_USER_ID, updatedBy: TEST_USER_ID };
    const order = await outsider.order.create({
      data: {
        customerId: randomUUID(),
        eventId,
        status: 'held',
        ...users,
        seats: { create: { seatId: seat.id, price: PRICE, ...users } },
      },
    });
    insertedOrderIds.push(order.id);
    return order;
  }

  async function statusesInSeatMap(eventId: string): Promise<(string | undefined)[]> {
    const response = await request(app.getHttpServer()).get(`/events/${eventId}/seats`).expect(200);
    const { sections } = response.body as SeatMap;
    return sections.flatMap(({ seats = [] }) => seats.map(({ status }) => status));
  }

  async function storedOrders(eventId: string): Promise<Order[]> {
    return prisma.order.findMany({ where: { eventId }, include: { seats: true } });
  }

  async function storedSeats(eventId: string): Promise<Seat[]> {
    return prisma.seat.findMany({ where: { section: { eventId } }, orderBy: { number: 'asc' } });
  }

  async function expectNothingHeld(eventId: string): Promise<void> {
    await expect(storedOrders(eventId)).resolves.toEqual([]);
    await expect(
      prisma.seat.count({ where: { section: { eventId }, status: 'held' } }),
    ).resolves.toBe(0);
  }

  it('AC-26.2: of 100 customers who ask for one seat at the same moment, exactly one gets it', async () => {
    const { eventId, first: seat } = await createEventWithTwoSeats();
    const customers = await Promise.all(
      Array.from({ length: CUSTOMERS }, async () => createCaller(app)),
    );

    const { answers } = await outsider.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM seats WHERE id = ${seat.id}::uuid FOR UPDATE`;
      const pending = Promise.all(
        customers.map(async ({ accessToken }) =>
          send({ eventId, seatIds: [seat.id] }, accessToken),
        ),
      );
      await expectWaitingForLock(outsider, POOL_MAX);
      return { answers: pending };
    });
    const responses = await answers;

    const winners = customers.filter((_customer, index) => responses[index]?.status === 201);
    const refusals = responses.filter(({ status }) => status !== 201);
    expect(winners).toHaveLength(1);
    expect(refusals).toHaveLength(CUSTOMERS - 1);
    for (const refusal of refusals) {
      expectProblem(refusal, SEAT_UNAVAILABLE);
    }
    await expect(storedOrders(eventId)).resolves.toMatchObject([
      { customerId: winners[0]?.userId, seats: [{ seatId: seat.id }] },
    ]);
    await expect(statusesInSeatMap(eventId)).resolves.toEqual(['held', 'available']);
  });

  it('AC-26.1: holds a free seat in an order that belongs to the caller', async () => {
    const { eventId, first: seat, second } = await createEventWithTwoSeats();

    const response = await send({ eventId, seatIds: [seat.id] }, ana.accessToken);

    const { id, createdAt } = response.body as CustomerOrder;
    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      id: expect.any(String) as string,
      eventId,
      status: 'held',
      createdAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/) as string,
      seats: [
        {
          seatId: seat.id,
          sectionName: 'Stalls',
          row: 'A',
          number: 1,
          price: { amount: PRICE, currency: 'VND' },
        },
      ],
    });
    const byAna = {
      createdAt: expect.any(Date) as Date,
      createdBy: ana.userId,
      updatedAt: expect.any(Date) as Date,
      updatedBy: ana.userId,
    };
    await expect(storedOrders(eventId)).resolves.toEqual([
      {
        ...byAna,
        id,
        customerId: ana.userId,
        eventId,
        status: 'held',
        createdAt: new Date(createdAt),
        seats: [
          {
            ...byAna,
            id: expect.any(String) as string,
            orderId: id,
            seatId: seat.id,
            price: PRICE,
            releasedAt: null,
          },
        ],
      },
    ]);
    await expect(storedSeats(eventId)).resolves.toEqual([
      {
        ...seat,
        status: 'held',
        updatedAt: expect.any(Date) as Date,
        updatedBy: ana.userId,
      },
      second,
    ]);
    expect(Math.abs(Date.now() - Date.parse(createdAt))).toBeLessThan(60_000);
    await expect(statusesInSeatMap(eventId)).resolves.toEqual(['held', 'available']);
  });

  it('AC-26.1: stores the time of the order in whole milliseconds, exactly as in the answer', async () => {
    const { first: seat } = await createEventWithTwoSeats();

    const { id, createdAt } = (await hold(seat, ana)).body as CustomerOrder;

    await expect(
      prisma.$queryRaw`
        SELECT created_at = ${createdAt}::timestamptz AS "isExact"
        FROM orders WHERE id = ${id}::uuid`,
    ).resolves.toEqual([{ isExact: true }]);
  });

  it('AC-26.1: finds the event and the seat when their IDs are in upper case', async () => {
    const { eventId, first: seat } = await createEventWithTwoSeats();

    const response = await send(
      { eventId: eventId.toUpperCase(), seatIds: [seat.id.toUpperCase()] },
      ana.accessToken,
    );

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ eventId, seats: [{ seatId: seat.id }] });
  });

  it('AC-26.1: holds a seat and shows the seat map while someone else takes the seat next to it', async () => {
    const { eventId, first, second } = await createEventWithTwoSeats();

    const otherHold = prisma.$transaction(async (tx) => {
      await app
        .get(SeatsService, { strict: false })
        .hold(tx, { eventId, seatIds: [first.id], customerId: TEST_USER_ID });

      expect((await hold(second, ana)).status).toBe(201);
      await expect(statusesInSeatMap(eventId)).resolves.toEqual(['available', 'held']);
      throw new Error('the other hold is given up');
    });

    await expect(otherHold).rejects.toThrow('the other hold is given up');
  });

  it('AC-26.3: refuses a held seat to everyone, also to the customer who holds it', async () => {
    const { eventId, first: seat } = await createEventWithTwoSeats();
    await hold(seat, ana);
    const before = await storedOrders(eventId);

    for (const customer of [ana, await createCaller(app)]) {
      expectProblem(await hold(seat, customer), SEAT_UNAVAILABLE);
    }

    expect(before).toHaveLength(1);
    await expect(storedOrders(eventId)).resolves.toEqual(before);
    await expect(statusesInSeatMap(eventId)).resolves.toEqual(['held', 'available']);
  });

  it('AC-26.3: the database refuses a second order for a seat until the first gives it back', async () => {
    const { eventId, first: seat } = await createEventWithTwoSeats();
    const { id: orderId } = await insertOrder({ eventId, seat });

    await expect(insertOrder({ eventId, seat })).rejects.toMatchObject({ code: 'P2002' });

    await outsider.orderSeat.updateMany({
      where: { orderId },
      data: { releasedAt: new Date(), updatedBy: TEST_USER_ID },
    });
    await expect(insertOrder({ eventId, seat })).resolves.toMatchObject({ eventId });
  });

  it('AC-26.3: stores nothing when only the database notices that the seat is taken', async () => {
    const { eventId, first: seat } = await createEventWithTwoSeats();
    const { id } = await insertOrder({ eventId, seat });

    expectProblem(await hold(seat, ana), INTERNAL_ERROR);

    await expect(storedOrders(eventId)).resolves.toMatchObject([{ id }]);
    await expect(statusesInSeatMap(eventId)).resolves.toEqual(['available', 'available']);
  });

  it('AC-26.4: answers in the same way for everything that the customer cannot find', async () => {
    const published = await createEventWithTwoSeats();
    const other = await createEventWithTwoSeats();
    const draft = await createEventWithTwoSeats({ status: 'draft' });

    const problems = [];
    for (const [eventId, seatId] of [
      [UNKNOWN_ID, published.first.id],
      [draft.eventId, draft.first.id],
      [published.eventId, UNKNOWN_ID],
      [published.eventId, other.first.id],
    ]) {
      const response = await send({ eventId, seatIds: [seatId] }, ana.accessToken);
      problems.push({ ...expectProblem(response, NOT_FOUND), correlationId: '' });
    }

    expect(problems).toEqual(Array(4).fill(problems[0]));
    for (const { eventId } of [published, other, draft]) {
      await expectNothingHeld(eventId);
    }
  });

  it.each(['organizer', 'admin'] as const)(
    'AC-26.5: refuses a caller with the role %s, whatever they send',
    async (role) => {
      const { eventId, first: seat } = await createEventWithTwoSeats();
      const { accessToken } = await createCaller(app, role);

      for (const body of [{ eventId, seatIds: [seat.id] }, {}]) {
        expectProblem(await send(body, accessToken), FORBIDDEN);
      }
      await expectNothingHeld(eventId);
    },
  );

  it('AC-26.5: refuses a caller without a valid access token', async () => {
    const { eventId, first: seat } = await createEventWithTwoSeats();

    for (const accessToken of [undefined, `${ana.accessToken}x`]) {
      expectProblem(await send({ eventId, seatIds: [seat.id] }, accessToken), UNAUTHORIZED);
    }
    await expectNothingHeld(eventId);
  });

  it('AC-26.6: names every invalid field and repeats no value', async () => {
    const { eventId, first, second } = await createEventWithTwoSeats();
    const seatIds = [first.id];

    for (const [body, expected] of [
      [{}, { eventId: 'is required', seatIds: 'is required' }],
      [
        { eventId: 'x9', seatIds: ['x9'] },
        { 'eventId': 'must be a valid ID', 'seatIds.0': 'must be a valid ID' },
      ],
      [{ eventId, seatIds: first.id }, { seatIds: 'must be a list' }],
      [{ eventId, seatIds: [] }, { seatIds: 'must name exactly one seat' }],
      [{ eventId, seatIds: [first.id, second.id] }, { seatIds: 'must name exactly one seat' }],
      [{ eventId, seatIds, customerId: UNKNOWN_ID }, { customerId: 'is not allowed' }],
    ] as const) {
      const response = await send(body, ana.accessToken);

      const { errors = [] } = expectProblem(response, INVALID);
      expect(Object.fromEntries(errors.map(({ field, message }) => [field, message]))).toEqual(
        expected,
      );
      for (const value of ['x9', first.id, UNKNOWN_ID]) {
        expect(response.text).not.toContain(value);
      }
    }
    await expectNothingHeld(eventId);
  });

  it('AC-26.6: refuses an event sold by section, whatever seat is named', async () => {
    const { id: eventId } = await createEvent(prisma, { sellingMode: 'by_section' });
    const seated = await createSeatedSection(prisma, { eventId, name: 'Stalls', rows: [1] });
    const standing = await createStandingSection(prisma, { eventId, name: 'Pit', places: 1 });

    for (const seatId of [seated.seats[0]?.id, standing.seats[0]?.id, UNKNOWN_ID]) {
      const response = await send({ eventId, seatIds: [seatId] }, ana.accessToken);

      expect(expectProblem(response, INVALID).errors).toEqual([
        { field: 'seatIds', message: 'must not be used for an event that is sold by section' },
      ]);
    }
    await expectNothingHeld(eventId);
  });

  // Keep this test last: it looks for what the refused requests of all tests above it left behind.
  it('AC-26.2, AC-26.3: only granted requests left an order and a held seat', async () => {
    const orders = await prisma.order.findMany({ select: { id: true } });
    const heldSeats = await prisma.seat.findMany({ where: { status: 'held' } });

    const grantedSeatIds = grantedOrders.flatMap(({ seats }) => seats.map(({ seatId }) => seatId));
    const expectedOrderIds = [...insertedOrderIds, ...grantedOrders.map(({ id }) => id)];
    expect(grantedOrders.length).toBeGreaterThan(4);
    expect(orders.map(({ id }) => id).sort()).toEqual(expectedOrderIds.sort());
    expect(heldSeats.map(({ id }) => id).sort()).toEqual(grantedSeatIds.sort());
  });
});
