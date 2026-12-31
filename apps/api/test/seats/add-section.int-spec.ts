import type { Server } from 'node:http';

import type { INestApplication } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import type { components } from '@stagepass/contracts';
import request, { type Response } from 'supertest';

import { PrismaService } from '../../src/database/prisma.service.js';
import { type Event, PrismaClient } from '../../src/generated/prisma/client.js';
import { startApp } from '../support/app.js';
import { type Caller, createCaller } from '../support/booking.js';
import { startDatabase, TEST_USER_ID, type TestDatabase } from '../support/database.js';
import { createEvent } from '../support/events.js';
import { expectWaitingForLock } from '../support/locks.js';
import { expectProblem } from '../support/problem.js';
import { whileCommitsAreRefused } from '../support/refused-commits.js';

type OrganizerSection = components['schemas']['OrganizerSection'];
type SeatMap = components['schemas']['SeatMap'];

const UNKNOWN_ID = '6f1f0c5e-0b1c-4c55-9b6e-2f3d1f0a7c11';
const ANY_ID = expect.stringMatching(/^[0-9a-f-]{36}$/) as string;
const FORBIDDEN = { status: 403, code: 'FORBIDDEN' };
const INVALID = { status: 400, code: 'VALIDATION_FAILED' };
const NAME_TAKEN = { status: 409, code: 'SECTION_NAME_TAKEN' };
const NOT_FOUND = { status: 404, code: 'NOT_FOUND' };
const UNAUTHORIZED = { status: 401, code: 'UNAUTHORIZED' };
const REQUESTS_AT_ONCE = 10;
const MAX_SECTIONS = 200;

const SEATED = { name: 'Stalls', price: 900_000, seatingType: 'seated', rows: [3, 2] };
const STANDING = { name: 'Front', price: 700_000, seatingType: 'standing', places: 5 };

function limitReached(detail: string): { status: number; code: string; detail: string } {
  return { status: 409, code: 'EVENT_LIMIT_REACHED', detail };
}

describe('POST /events/{eventId}/sections (US-29)', () => {
  let database: TestDatabase;
  let app: INestApplication<Server>;
  let prisma: PrismaService;
  let outsider: PrismaClient;
  let organizer: Caller;

  beforeAll(async () => {
    database = await startDatabase();
    outsider = new PrismaClient({ adapter: new PrismaPg({ connectionString: database.url }) });
    await outsider.$executeRaw`
      ALTER ROLE CURRENT_USER SET default_transaction_isolation = 'repeatable read'`;
    ({ app } = await startApp({ databaseUrl: database.url }));
    prisma = app.get(PrismaService, { strict: false });
    organizer = await createCaller(app, 'organizer');
  });

  beforeEach(async () => {
    await prisma.$executeRaw`TRUNCATE sections, seats CASCADE`;
  });

  afterAll(async () => {
    await outsider.$disconnect();
    await app.close();
    await database.stop();
  });

  async function ownEvent(event: Partial<Event> = {}): Promise<Event> {
    return createEvent(prisma, { organizerId: organizer.userId, status: 'draft', ...event });
  }

  async function send(eventId: string, body: object, accessToken?: string): Promise<Response> {
    const call = request(app.getHttpServer()).post(`/events/${eventId}/sections`).send(body);
    return accessToken === undefined ? call : call.auth(accessToken, { type: 'bearer' });
  }

  async function add(eventId: string, body: object): Promise<Response> {
    return send(eventId, body, organizer.accessToken);
  }

  async function added(eventId: string, body: object): Promise<OrganizerSection> {
    const response = await add(eventId, body);
    expect(response.status).toBe(201);
    return response.body as OrganizerSection;
  }

  async function addAtOnce(eventId: string, bodies: object[]): Promise<Response[]> {
    // Lets everyone read and nobody write, so without the lock of the event all would have counted.
    const { answers } = await outsider.$transaction(async (tx) => {
      await tx.$executeRaw`LOCK TABLE sections IN SHARE MODE`;
      const pending = Promise.all(
        bodies.map(async (body, index) =>
          add(index % 2 === 0 ? eventId : eventId.toUpperCase(), body),
        ),
      );
      await expectWaitingForLock(outsider, bodies.length);
      return { answers: pending };
    });
    return answers;
  }

  async function publishedSeatMap(eventId: string): Promise<SeatMap> {
    await request(app.getHttpServer())
      .post(`/events/${eventId}/publish`)
      .auth(organizer.accessToken, { type: 'bearer' })
      .expect(200);
    const response = await request(app.getHttpServer()).get(`/events/${eventId}/seats`).expect(200);
    return response.body as SeatMap;
  }

  async function countSeats(eventId: string): Promise<number> {
    return prisma.seat.count({ where: { section: { eventId } } });
  }

  async function expectNothingCreated(): Promise<void> {
    await expect(prisma.section.count()).resolves.toBe(0);
    await expect(prisma.seat.count()).resolves.toBe(0);
  }

  it('AC-29.1: creates exactly the seats of each row, which everyone sees after publishing', async () => {
    const { id: eventId } = await ownEvent();
    const rows = [3, 1, ...Array.from({ length: 23 }, () => 1), 2, 4];

    const section = await added(eventId, { ...SEATED, name: '  Khán đài <b>A</b>\n', rows });

    expect(section).toEqual({
      id: ANY_ID,
      name: 'Khán đài <b>A</b>',
      price: { amount: 900_000, currency: 'VND' },
      seatingType: 'seated',
      seatCount: 33,
    });
    const { sections } = await publishedSeatMap(eventId);
    expect(sections).toHaveLength(1);
    const seats = sections[0]?.seats ?? [];
    expect(seats).toHaveLength(33);
    expect(new Set(seats.map(({ status }) => status))).toEqual(new Set(['available']));
    const labels = seats.map(({ row, number }) => `${row}${String(number)}`);
    expect(labels.slice(0, 5)).toEqual(['A1', 'A2', 'A3', 'B1', 'C1']);
    expect(labels.slice(-7)).toEqual(['Y1', 'Z1', 'Z2', 'AA1', 'AA2', 'AA3', 'AA4']);
  });

  it('AC-29.1: a section that is added to a published event is in the seat map at once', async () => {
    const { id: eventId } = await ownEvent();
    await publishedSeatMap(eventId);

    const { id } = await added(eventId, SEATED);

    const { sections } = await publishedSeatMap(eventId);
    expect(sections.map((section) => section.id)).toEqual([id]);
    expect(sections[0]?.seats).toHaveLength(5);
  });

  it.each([SEATED, STANDING])(
    'AC-29.1: creates neither the section nor a seat when the commit fails: $seatingType',
    async (section) => {
      const { id: eventId } = await ownEvent({ sellingMode: 'by_section' });

      await whileCommitsAreRefused(outsider, 'INSERT ON seats', async () => {
        expectProblem(await add(eventId, section), { status: 500, code: 'INTERNAL_ERROR' });
      });

      await expectNothingCreated();
    },
  );

  it.each([SEATED, STANDING])(
    'AC-42.2: the section and its seats name the organizer: $seatingType',
    async (section) => {
      const { id: eventId } = await ownEvent({ sellingMode: 'by_section' });
      const user = { createdBy: organizer.userId, updatedBy: organizer.userId };

      await added(eventId, section);

      await expect(prisma.section.count({ where: user })).resolves.toBe(1);
      await expect(prisma.seat.count({ where: user })).resolves.toBe(5);
      await expect(prisma.seat.count()).resolves.toBe(5);
    },
  );

  it('AC-29.2: creates exactly the places of a standing section, without row and number', async () => {
    const { id: eventId } = await ownEvent({ sellingMode: 'by_section' });

    const standing = await added(eventId, { ...STANDING, places: 10_000 });
    const seated = await added(eventId, SEATED);

    expect(standing).toEqual({
      id: ANY_ID,
      name: 'Front',
      price: { amount: 700_000, currency: 'VND' },
      seatingType: 'standing',
      seatCount: 10_000,
    });
    const place = { row: null, rowPosition: null, number: null, status: 'available' } as const;
    const sectionId = standing.id;
    await expect(prisma.seat.count({ where: { sectionId } })).resolves.toBe(10_000);
    await expect(prisma.seat.count({ where: { sectionId, ...place } })).resolves.toBe(10_000);
    const { sections } = await publishedSeatMap(eventId);
    expect(sections).toEqual(
      [standing, seated].map(({ id, name, price, seatingType }) => ({
        id,
        name,
        price,
        seatingType,
        available: true,
      })),
    );
  });

  it('AC-29.3: answers for an event of another organizer as for an unknown ID', async () => {
    const other = await createCaller(app, 'organizer');
    const draft = await ownEvent({ organizerId: other.userId });
    const published = await ownEvent({ organizerId: other.userId, status: 'published' });

    const forUnknown = expectProblem(await add(UNKNOWN_ID, SEATED), NOT_FOUND);
    for (const { id } of [draft, published]) {
      const forOther = expectProblem(await add(id, SEATED), NOT_FOUND);
      expect({ ...forOther, correlationId: '' }).toEqual({ ...forUnknown, correlationId: '' });
    }

    await expectNothingCreated();
    expect((await send(draft.id, SEATED, other.accessToken)).status).toBe(201);
  });

  it.each(['customer', 'admin'] as const)(
    'AC-29.3: refuses the role %s, also for an event that belongs to the caller',
    async (role) => {
      const caller = await createCaller(app, role);
      const { id } = await ownEvent({ organizerId: caller.userId });

      for (const body of [SEATED, {}]) {
        expectProblem(await send(id, body, caller.accessToken), FORBIDDEN);
      }
      await expectNothingCreated();
    },
  );

  it('AC-29.3: refuses a caller without a valid access token', async () => {
    const { id } = await ownEvent();

    for (const accessToken of [undefined, `${organizer.accessToken}x`]) {
      expectProblem(await send(id, SEATED, accessToken), UNAUTHORIZED);
    }
    await expectNothingCreated();
  });

  it.each([
    ['name: is required', SEATED, { name: undefined }],
    ['name: must not be empty', SEATED, { name: ' \t' }],
    ['name: must be at most 100 characters long', SEATED, { name: 'x'.repeat(101) }],
    ['name: must be one line of plain text', SEATED, { name: 'x9\nx9' }],
    ['price: is required', SEATED, { price: undefined }],
    ['price: must be at least 1', SEATED, { price: 0 }],
    ['price: must be a whole number', SEATED, { price: 77.5 }],
    ['price: must be a number', SEATED, { price: '77' }],
    ['price: must be at most 100000000', SEATED, { price: 100_000_001 }],
    ['rows: is required', SEATED, { rows: undefined }],
    ['rows: must not be empty', SEATED, { rows: [] }],
    ['rows: must be at most 200 entries long', SEATED, { rows: new Array(201).fill(1) }],
    ['rows: must be at most 200 entries long', SEATED, { rows: new Array(40_000).fill(0) }],
    ['rows.1: must be at least 1', SEATED, { rows: [3, 0] }],
    ['rows.0: must be a whole number', SEATED, { rows: [77.5] }],
    ['rows: must not have more than 10000 seats together', SEATED, { rows: [9999, 2] }],
    ['places: is not allowed', SEATED, { places: 5 }],
    ['seatingType: must be one of seated, standing', SEATED, { seatingType: undefined }],
    ['seatingType: must be one of seated, standing', SEATED, { seatingType: 'x9' }],
    ['organizerId: is not allowed', SEATED, { organizerId: 'x9' }],
    ['places: is required', STANDING, { places: undefined }],
    ['places: must be at least 1', STANDING, { places: 0 }],
    ['places: must be at most 10000', STANDING, { places: 10_001 }],
    ['rows: is not allowed', STANDING, { rows: [5] }],
  ])('AC-29.4: refuses a wrong detail: %s', async (error, section, change) => {
    const { id } = await ownEvent({ sellingMode: 'by_section' });

    const { errors } = expectProblem(await add(id, { ...section, ...change }), INVALID);

    expect(errors?.map(({ field, message }) => `${field}: ${message}`)).toEqual([error]);
    await expectNothingCreated();
  });

  it('AC-29.4: names a row that is too long, and every mistake at once', async () => {
    const { id } = await ownEvent();

    const tooLong = expectProblem(await add(id, { ...SEATED, rows: [10_001] }), INVALID);
    const several = expectProblem(
      await add(id, { name: '', price: 0, seatingType: 'standing', status: 'x9' }),
      INVALID,
    );

    expect(tooLong.errors?.map(({ field }) => field)).toEqual(['rows.0', 'rows']);
    expect(several.errors?.map(({ field }) => field).sort()).toEqual([
      'name',
      'places',
      'price',
      'status',
    ]);
    await expectNothingCreated();
  });

  it('AC-29.4: refuses a standing section in an event sold by seat, and a text that is no ID', async () => {
    const { id } = await ownEvent();

    const standing = expectProblem(await add(id, STANDING), INVALID);
    const noId = expectProblem(await add('abc', SEATED), INVALID);

    expect(standing.errors).toEqual([
      { field: 'seatingType', message: 'must be seated in an event that is sold by seat' },
    ]);
    expect(noId.errors).toEqual([{ field: 'eventId', message: 'must be a valid ID' }]);
    await expectNothingCreated();
  });

  it('AC-29.5: refuses a name that the event has already, but not in another event', async () => {
    const { id } = await ownEvent();
    const other = await ownEvent();
    await added(id, SEATED);

    for (const name of ['Stalls', ' Stalls ']) {
      expectProblem(await add(id, { ...SEATED, name, rows: [7] }), NAME_TAKEN);
    }

    await expect(countSeats(id)).resolves.toBe(5);
    await added(id, { ...SEATED, name: 'stalls' });
    await added(other.id, SEATED);
  });

  it('AC-29.5: one of 10 requests with one name at the same moment creates the section', async () => {
    const { id } = await ownEvent();

    const responses = await addAtOnce(
      id,
      Array.from({ length: REQUESTS_AT_ONCE }, () => SEATED),
    );

    const refused = responses.filter(({ status }) => status !== 201);
    expect(refused).toHaveLength(REQUESTS_AT_ONCE - 1);
    for (const response of refused) {
      expectProblem(response, NAME_TAKEN);
    }
    await expect(prisma.section.count()).resolves.toBe(1);
    await expect(countSeats(id)).resolves.toBe(5);
  });

  it.each([
    ['by_seat', [4999], 'This event can have at most 5000 seats.'],
    [
      'by_section',
      [10_000, 10_000, 10_000, 10_000, 9999],
      'This event can have at most 50000 seats.',
    ],
  ] as const)(
    'AC-29.6: fills an event sold %s up to its limit and not beyond',
    async (sellingMode, sizes, detail) => {
      const { id } = await ownEvent({ sellingMode });
      for (const [index, size] of sizes.entries()) {
        await added(id, { ...SEATED, name: `Block ${String(index)}`, rows: [size] });
      }
      const limit = sizes.reduce((total, size) => total + size, 1);

      expectProblem(await add(id, { ...SEATED, rows: [2] }), limitReached(detail));
      await expect(countSeats(id)).resolves.toBe(limit - 1);
      await added(id, { ...SEATED, rows: [1] });
      expectProblem(await add(id, { ...SEATED, name: 'Late', rows: [1] }), limitReached(detail));
      expectProblem(await add(id, { ...SEATED, rows: [1] }), NAME_TAKEN);

      await expect(countSeats(id)).resolves.toBe(limit);
    },
  );

  it('AC-29.6: accepts the 200th section and refuses the next', async () => {
    const { id: eventId } = await ownEvent();
    await prisma.section.createMany({
      data: Array.from({ length: MAX_SECTIONS - 1 }, (_, index) => ({
        eventId,
        name: `Block ${String(index)}`,
        price: 1,
        seatingType: 'seated' as const,
        createdBy: TEST_USER_ID,
        updatedBy: TEST_USER_ID,
      })),
    });

    await added(eventId, SEATED);
    const refused = await add(eventId, { ...SEATED, name: 'Late' });

    expectProblem(refused, limitReached('An event can have at most 200 sections.'));
    await expect(prisma.section.count()).resolves.toBe(MAX_SECTIONS);
    await expect(countSeats(eventId)).resolves.toBe(5);
  });

  it('AC-29.6: 10 requests at the same moment do not pass the limit together', async () => {
    const { id } = await ownEvent();
    await added(id, { ...SEATED, rows: [4995] });

    const responses = await addAtOnce(
      id,
      Array.from({ length: REQUESTS_AT_ONCE }, (_, index) => ({
        ...SEATED,
        name: `Box ${String(index)}`,
        rows: [1],
      })),
    );

    const refused = responses.filter(({ status }) => status !== 201);
    expect(refused).toHaveLength(5);
    for (const response of refused) {
      expectProblem(response, limitReached('This event can have at most 5000 seats.'));
    }
    await expect(countSeats(id)).resolves.toBe(5000);
  });
});
