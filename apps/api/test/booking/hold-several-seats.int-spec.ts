import type { Server } from 'node:http';

import type { INestApplication } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import type { components } from '@stagepass/contracts';
import type { Response } from 'supertest';

import { POOL_MAX, PrismaService } from '../../src/database/prisma.service.js';
import { PrismaClient, type Seat } from '../../src/generated/prisma/client.js';
import { startApp } from '../support/app.js';
import {
  type Caller,
  createCaller,
  expectNothingHeld,
  seatMapStatuses,
  sendOrder,
  storedOrders,
} from '../support/booking.js';
import { startDatabase, TEST_USER_ID, type TestDatabase } from '../support/database.js';
import { createEvent, daysFromNow } from '../support/events.js';
import { expectWaitingForLock } from '../support/locks.js';
import type { LogCapture, LogLine } from '../support/log-capture.js';
import { expectProblem } from '../support/problem.js';
import { createSeatedSection } from '../support/seats.js';

type CustomerOrder = components['schemas']['CustomerOrder'];

const UNKNOWN_ID = '6f1f0c5e-0b1c-4c55-9b6e-2f3d1f0a7c11';
const EVENT_ALREADY_STARTED = { status: 409, code: 'EVENT_ALREADY_STARTED' };
const INVALID = { status: 400, code: 'VALIDATION_FAILED' };
const NOT_FOUND = { status: 404, code: 'NOT_FOUND' };
const SEAT_UNAVAILABLE = { status: 409, code: 'SEAT_UNAVAILABLE' };
const CUSTOMERS = 100;
/** No common factor with 10, so no seat twice in one choice. */
const STEPS = [1, 3, 7, 9];

interface EventWithSeats {
  eventId: string;
  seatIds: string[];
}

function idsOf(seats: Pick<Seat, 'id'>[]): string[] {
  return seats.map(({ id }) => id);
}

function overlappingChoice(seatIds: string[], customer: number): string[] {
  const step = STEPS[customer % STEPS.length] ?? 1;
  return Array.from(
    { length: 2 + (customer % 3) },
    (_, index) => seatIds[(customer + index * step) % seatIds.length] ?? '',
  );
}

describe('POST /orders with several seats (US-28)', () => {
  const grantedOrders: CustomerOrder[] = [];
  let database: TestDatabase;
  let app: INestApplication<Server>;
  let logs: LogCapture;
  let prisma: PrismaService;
  let outsider: PrismaClient;
  let ana: Caller;

  beforeAll(async () => {
    database = await startDatabase();
    outsider = new PrismaClient({ adapter: new PrismaPg({ connectionString: database.url }) });
    await outsider.$executeRaw`
      ALTER ROLE CURRENT_USER SET default_transaction_isolation = 'repeatable read'`;
    ({ app, logs } = await startApp({ databaseUrl: database.url }));
    prisma = app.get(PrismaService, { strict: false });
    ana = await createCaller(app);
  });

  afterAll(async () => {
    await outsider.$disconnect();
    await app.close();
    await database.stop();
  });

  async function hold(eventId: string, seatIds: string[], customer = ana): Promise<Response> {
    const response = await sendOrder(app, { eventId, seatIds }, customer.accessToken);
    if (response.status === 201) {
      grantedOrders.push(response.body as CustomerOrder);
    }
    return response;
  }

  async function createEventWithSeats(
    count: number,
    event: Parameters<typeof createEvent>[1] = {},
  ): Promise<EventWithSeats> {
    const { id: eventId } = await createEvent(prisma, event);
    const { seats } = await createSeatedSection(prisma, { eventId, rows: [count] });
    return { eventId, seatIds: idsOf(seats) };
  }

  async function heldSeatIds(eventId: string): Promise<string[]> {
    return idsOf(await prisma.seat.findMany({ where: { section: { eventId }, status: 'held' } }));
  }

  function orderLinesOf(response: Response): LogLine[] {
    return logs
      .linesFor(String(response.headers['x-correlation-id']))
      .filter((line) => 'orderId' in line);
  }

  it('AC-28.3: locks the seats by their IDs, whatever order the customer sent', async () => {
    const { eventId } = await createEventWithSeats(10);
    const stored = await outsider.$queryRaw<{ id: string }[]>`
      SELECT seats.id FROM seats JOIN sections ON sections.id = section_id
      WHERE event_id = ${eventId}::uuid ORDER BY seats.ctid`;
    const ids = idsOf(stored);
    // Without ORDER BY, the seat stored first is locked first.
    const position = ids.findIndex((id, index) => id > (ids[index + 1] ?? id));
    const [higher, lower] = ids.slice(position, position + 2) as [string, string];

    const { answer } = await outsider.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM seats WHERE id = ${lower}::uuid FOR UPDATE`;
      const pending = hold(eventId, [higher, lower]);
      await expectWaitingForLock(outsider, 1);
      await expect(
        tx.$queryRaw`SELECT id FROM seats WHERE id = ${higher}::uuid FOR UPDATE SKIP LOCKED`,
      ).resolves.toEqual([{ id: higher }]);
      return { answer: pending };
    });

    expect((await answer).status).toBe(201);
  });

  it('AC-28.3: of 100 customers with overlapping choices, each gets all of their seats or none', async () => {
    const { eventId, seatIds } = await createEventWithSeats(10);
    const customers = await Promise.all(
      Array.from({ length: CUSTOMERS }, async () => createCaller(app)),
    );
    const choices = customers.map((_customer, index) => overlappingChoice(seatIds, index));

    const { answers } = await outsider.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM seats WHERE id = ${seatIds[0]}::uuid FOR UPDATE`;
      const pending = Promise.all(
        customers.map(async (customer, index) => hold(eventId, choices[index] ?? [], customer)),
      );
      await expectWaitingForLock(outsider, POOL_MAX);
      return { answers: pending };
    });
    const responses = await answers;

    const winners = responses.flatMap(({ status }, index) => (status === 201 ? [index] : []));
    expect(winners.length).toBeGreaterThan(1);
    for (const refusal of responses.filter(({ status }) => status !== 201)) {
      expectProblem(refusal, SEAT_UNAVAILABLE);
    }
    const orders = await storedOrders(prisma, eventId);
    const seatsByCustomer = orders.map(({ customerId, seats }) => [
      customerId,
      seats.map(({ seatId }) => seatId).sort(),
    ]);
    expect(Object.fromEntries(seatsByCustomer)).toEqual(
      Object.fromEntries(
        winners.map((index) => [customers[index]?.userId, [...(choices[index] ?? [])].sort()]),
      ),
    );
    const sold = orders.flatMap(({ seats }) => seats.map(({ seatId }) => seatId));
    expect(orders).toHaveLength(winners.length);
    expect(new Set(sold).size).toBe(sold.length);
    expect((await heldSeatIds(eventId)).sort()).toEqual(sold.sort());
  });

  it('AC-28.1: holds 4 seats of two sections in one order, in the order of the seat map', async () => {
    const { id: eventId } = await createEvent(prisma, { maxSeatsPerOrder: 4 });
    const rows = Array.from({ length: 27 }, () => 2);
    const stalls = await createSeatedSection(prisma, { eventId, name: 'Stalls', price: 900, rows });
    const box = await createSeatedSection(prisma, { eventId, name: 'Box', price: 1500, rows: [1] });
    const [rowZ, , rowAaFirst, rowAaSecond] = stalls.seats.slice(-4) as [Seat, Seat, Seat, Seat];
    const [boxSeat] = box.seats as [Seat];

    const response = await hold(eventId, idsOf([rowAaSecond, rowZ, boxSeat, rowAaFirst]));

    expect(response.status).toBe(201);
    const { id, seats } = response.body as CustomerOrder;
    const inStalls = { sectionName: 'Stalls', price: { amount: 900, currency: 'VND' } };
    expect(seats).toEqual([
      {
        seatId: boxSeat.id,
        sectionName: 'Box',
        row: 'A',
        number: 1,
        price: { amount: 1500, currency: 'VND' },
      },
      { ...inStalls, seatId: rowZ.id, row: 'Z', number: 1 },
      { ...inStalls, seatId: rowAaFirst.id, row: 'AA', number: 1 },
      { ...inStalls, seatId: rowAaSecond.id, row: 'AA', number: 2 },
    ]);
    const byAna = { createdBy: ana.userId, updatedBy: ana.userId };
    const orders = await storedOrders(prisma, eventId);
    expect(orders).toMatchObject([{ ...byAna, id, customerId: ana.userId, status: 'held' }]);
    const storedSeats = orders[0]?.seats ?? [];
    expect(Object.fromEntries(storedSeats.map(({ seatId, price }) => [seatId, price]))).toEqual({
      [boxSeat.id]: 1500,
      [rowZ.id]: 900,
      [rowAaFirst.id]: 900,
      [rowAaSecond.id]: 900,
    });
    expect(storedSeats).toMatchObject(Array(4).fill(byAna));
    await expect(
      prisma.seat.count({ where: { section: { eventId }, status: 'held', updatedBy: ana.userId } }),
    ).resolves.toBe(4);
    const statuses = await seatMapStatuses(app, eventId);
    expect(statuses.filter((status) => status === 'held')).toHaveLength(4);
  });

  it('AC-28.2: holds none of the seats when one of them is taken', async () => {
    const { eventId, seatIds } = await createEventWithSeats(3);
    const [first, taken, last] = seatIds as [string, string, string];
    await hold(eventId, [taken]);

    expectProblem(await hold(eventId, [first, taken, last]), SEAT_UNAVAILABLE);

    await expect(storedOrders(prisma, eventId)).resolves.toHaveLength(1);
    await expect(heldSeatIds(eventId)).resolves.toEqual([taken]);
  });

  it('AC-28.2: holds none of the seats when one of them is not in this event', async () => {
    const { eventId, seatIds } = await createEventWithSeats(2);
    const [free, taken] = seatIds as [string, string];
    const other = await createEventWithSeats(1);
    await hold(eventId, [taken]);

    for (const choice of [
      [free, UNKNOWN_ID],
      [free, ...other.seatIds],
      [taken, UNKNOWN_ID],
    ]) {
      expectProblem(await hold(eventId, choice), NOT_FOUND);
    }

    await expect(storedOrders(prisma, eventId)).resolves.toHaveLength(1);
    await expect(heldSeatIds(eventId)).resolves.toEqual([taken]);
    await expectNothingHeld(prisma, other.eventId);
  });

  it('AC-28.4: refuses a wrong number of seats and a seat that is named twice', async () => {
    const { eventId, seatIds } = await createEventWithSeats(11);
    const single = await createEventWithSeats(2, { maxSeatsPerOrder: 1 });
    const [first] = seatIds as [string];

    for (const [event, choice, message] of [
      [eventId, [], 'must name at least one seat'],
      [eventId, seatIds.slice(0, 5), 'must not name more seats than the limit of 4'],
      [eventId, seatIds, 'must not name more seats than the limit of 10'],
      [single.eventId, single.seatIds, 'must not name more seats than the limit of 1'],
      [eventId, [first, first], 'must not name a seat twice'],
      [eventId, [first, first.toUpperCase()], 'must not name a seat twice'],
    ] as const) {
      const response = await hold(event, [...choice]);

      expect(expectProblem(response, INVALID).errors).toEqual([{ field: 'seatIds', message }]);
      for (const id of choice) {
        expect(response.text).not.toContain(id);
      }
    }
    await expectNothingHeld(prisma, eventId);
    await expectNothingHeld(prisma, single.eventId);
  });

  it('AC-28.5: refuses every seat of an event that has started, free or not', async () => {
    const { eventId, seatIds } = await createEventWithSeats(2);
    const [taken, free] = seatIds as [string, string];
    await hold(eventId, [taken]);
    await prisma.event.update({
      where: { id: eventId },
      data: { startsAt: daysFromNow(-1), updatedBy: TEST_USER_ID },
    });

    expectProblem(await hold(eventId, [free]), EVENT_ALREADY_STARTED);
    expectProblem(await hold(eventId, [taken]), EVENT_ALREADY_STARTED);

    await expect(heldSeatIds(eventId)).resolves.toEqual([taken]);
  });

  it.each([
    ['is still free', 'available'],
    ['was taken in the meantime', 'held'],
  ] as const)(
    'AC-28.5, AC-28.6: refuses a hold that waited beyond the start for a seat that %s',
    async (_case, status) => {
      const { eventId, seatIds } = await createEventWithSeats(2);
      // Database clock: may differ from the clock of the test.
      await outsider.$executeRaw`
      UPDATE events
      SET starts_at = clock_timestamp() + interval '2 seconds',
        updated_at = clock_timestamp(),
        updated_by = ${TEST_USER_ID}::uuid
      WHERE id = ${eventId}::uuid`;

      const { answer } = await outsider.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM seats WHERE id = ${seatIds[0]}::uuid FOR UPDATE`;
        const pending = hold(eventId, seatIds);
        await expectWaitingForLock(outsider, 1);
        await tx.$executeRaw`
        SELECT pg_sleep(GREATEST(0, extract(epoch FROM starts_at - clock_timestamp())))
        FROM events WHERE id = ${eventId}::uuid`;
        await tx.seat.updateMany({
          where: { id: seatIds[0] ?? '' },
          data: { status, updatedBy: TEST_USER_ID },
        });
        return { answer: pending };
      });
      const response = await answer;
      await prisma.seat.updateMany({
        where: { id: seatIds[0] ?? '' },
        data: { status: 'available', updatedBy: TEST_USER_ID },
      });

      expectProblem(response, EVENT_ALREADY_STARTED);
      expect(orderLinesOf(response)).toEqual([]);
      await expectNothingHeld(prisma, eventId);
    },
  );

  it('AC-28.6: writes one log line for the change of an order, and none for a refusal', async () => {
    const { eventId, seatIds } = await createEventWithSeats(6);
    const started = await createEventWithSeats(1, { startsAt: daysFromNow(-1) });

    const response = await hold(eventId, seatIds.slice(0, 2));
    const refusals = [
      await hold(eventId, seatIds.slice(0, 2)),
      await hold(started.eventId, started.seatIds),
      await hold(eventId, [UNKNOWN_ID]),
      await hold(eventId, seatIds.slice(0, 5)),
    ];

    expect(orderLinesOf(response)).toEqual([
      {
        level: 30,
        time: expect.any(Number) as number,
        pid: expect.any(Number) as number,
        hostname: expect.any(String) as string,
        correlationId: response.headers['x-correlation-id'],
        orderId: (response.body as CustomerOrder).id,
        oldStatus: 'pending',
        newStatus: 'held',
        msg: 'Order changed',
      },
    ]);
    expect(refusals.map(({ status }) => status)).toEqual([409, 409, 404, 400]);
    expect(refusals.flatMap(orderLinesOf)).toEqual([]);
  });

  // Last on purpose: checks what the refusals above left behind.
  it('AC-28.2 to AC-28.5: only granted requests left an order and held seats', async () => {
    const orders = await prisma.order.findMany({ select: { id: true } });
    const heldSeats = await prisma.seat.findMany({ where: { status: 'held' } });

    const grantedSeatIds = grantedOrders.flatMap(({ seats }) => seats.map(({ seatId }) => seatId));
    expect(grantedOrders.length).toBeGreaterThan(6);
    expect(idsOf(orders).sort()).toEqual(idsOf(grantedOrders).sort());
    expect(idsOf(heldSeats).sort()).toEqual(grantedSeatIds.sort());
  });
});
