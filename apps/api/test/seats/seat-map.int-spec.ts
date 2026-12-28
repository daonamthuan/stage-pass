import type { Server } from 'node:http';

import type { INestApplication } from '@nestjs/common';
import type { components } from '@stagepass/contracts';
import request, { type Response } from 'supertest';

import { PrismaService } from '../../src/database/prisma.service.js';
import type { Seat } from '../../src/generated/prisma/client.js';
import { SeatsService } from '../../src/seats/seats.service.js';
import { startApp } from '../support/app.js';
import { startDatabase, TEST_USER_ID, type TestDatabase } from '../support/database.js';
import { createEvent, daysFromNow } from '../support/events.js';
import { expectProblem } from '../support/problem.js';
import { createSeatedSection, createStandingSection } from '../support/seats.js';

type SeatMap = components['schemas']['SeatMap'];

const UNKNOWN_ID = '6f1f0c5e-0b1c-4c55-9b6e-2f3d1f0a7c11';
const INVALID = { status: 400, code: 'VALIDATION_FAILED' };
const NOT_FOUND = { status: 404, code: 'NOT_FOUND' };
const DRAFT_SECTION = 'Secret section';

function publicSeat({ id, row, number, status }: Seat): Partial<Seat> {
  return { id, row, number, status };
}

describe('the seat map of an event (US-24)', () => {
  const answers: string[] = [];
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

  async function get(eventId: string): Promise<Response> {
    const response = await request(app.getHttpServer()).get(`/events/${eventId}/seats`);
    answers.push(response.text);
    return response;
  }

  async function getSeatMap(eventId: string): Promise<SeatMap> {
    const response = await get(eventId);
    expect(response.status).toBe(200);
    return response.body as SeatMap;
  }

  async function hold(seats: Seat[]): Promise<void> {
    const ids = seats.map(({ id }) => id);
    await prisma.seat.updateMany({
      where: { id: { in: ids } },
      data: { status: 'held', updatedBy: TEST_USER_ID },
    });
  }

  it('AC-24.1: lists every section and seat of an event sold by seat, with exactly their public details', async () => {
    const { id: eventId } = await createEvent(prisma);
    const stalls = await createSeatedSection(prisma, {
      eventId,
      name: 'Stalls',
      price: 900_000,
      rows: [2, 1],
    });
    const balcony = await createSeatedSection(prisma, {
      eventId,
      name: 'Ban công <b>trái</b>',
      price: 1,
      rows: [1],
    });

    await expect(getSeatMap(eventId)).resolves.toEqual({
      sections: [
        {
          id: balcony.id,
          name: 'Ban công <b>trái</b>',
          price: { amount: 1, currency: 'VND' },
          seatingType: 'seated',
          available: true,
          seats: balcony.seats.map(publicSeat),
        },
        {
          id: stalls.id,
          name: 'Stalls',
          price: { amount: 900_000, currency: 'VND' },
          seatingType: 'seated',
          available: true,
          seats: stalls.seats.map(publicSeat),
        },
      ],
    });
  });

  it('AC-24.1: lists the front row first, also with more than 26 rows and 9 seats', async () => {
    const { id: eventId } = await createEvent(prisma);
    await createSeatedSection(prisma, { eventId, rows: [11, ...Array<number>(26).fill(1)] });

    const { sections } = await getSeatMap(eventId);

    const labels = sections[0]?.seats?.map(({ row, number }) => `${row}${String(number)}`);
    expect(labels?.slice(0, 12)).toEqual('A1 A2 A3 A4 A5 A6 A7 A8 A9 A10 A11 B1'.split(' '));
    expect(labels?.slice(-3)).toEqual(['Y1', 'Z1', 'AA1']);
  });

  it('AC-24.1: answers with an empty list while the event has no sections', async () => {
    const { id } = await createEvent(prisma);

    await expect(getSeatMap(id)).resolves.toEqual({ sections: [] });
  });

  it('AC-24.1: the database refuses the same seat twice and the same name twice', async () => {
    const { id: eventId } = await createEvent(prisma);
    const { id: sectionId } = await createSeatedSection(prisma, { eventId, rows: [1] });
    const users = { createdBy: TEST_USER_ID, updatedBy: TEST_USER_ID };
    const seat = { sectionId, row: 'A', rowPosition: 1, number: 1, ...users };

    await expect(prisma.seat.create({ data: seat })).rejects.toThrow('Unique constraint');
    await expect(createSeatedSection(prisma, { eventId, rows: [1] })).rejects.toThrow(
      'Unique constraint',
    );
  });

  it('AC-24.2: shows which seats are held, and a section without a free seat as not available', async () => {
    const { id: eventId } = await createEvent(prisma);
    const partly = await createSeatedSection(prisma, { eventId, name: 'A partly', rows: [3] });
    const full = await createSeatedSection(prisma, { eventId, name: 'B full', rows: [1, 1] });
    await createSeatedSection(prisma, { eventId, name: 'C empty', rows: [] });
    await hold([...partly.seats.slice(1, 2), ...full.seats]);

    const { sections } = await getSeatMap(eventId);

    expect(
      sections.map(({ available, seats }) => [available, seats?.map(({ status }) => status)]),
    ).toEqual([
      [true, ['available', 'held', 'available']],
      [false, ['held', 'held']],
      [false, []],
    ]);
  });

  it('AC-24.3: lists only the sections of an event sold by section, also after it has started', async () => {
    const { id: eventId } = await createEvent(prisma, { sellingMode: 'by_section' });
    const stand = await createSeatedSection(prisma, { eventId, name: 'Stand', rows: [2, 2] });
    const pit = await createStandingSection(prisma, {
      eventId,
      name: 'Pit',
      price: 1_200_000,
      places: 3,
    });
    const expected = {
      sections: [
        {
          id: pit.id,
          name: 'Pit',
          price: { amount: 1_200_000, currency: 'VND' },
          seatingType: 'standing',
          available: true,
        },
        {
          id: stand.id,
          name: 'Stand',
          price: { amount: 500_000, currency: 'VND' },
          seatingType: 'seated',
          available: true,
        },
      ],
    };

    await expect(getSeatMap(eventId)).resolves.toEqual(expected);
    await prisma.event.update({
      where: { id: eventId },
      data: { startsAt: daysFromNow(-1), updatedBy: TEST_USER_ID },
    });
    await expect(getSeatMap(eventId)).resolves.toEqual(expected);
  });

  it('AC-24.4: a section is available as long as one place is free, and again when one is given back', async () => {
    const { id: eventId } = await createEvent(prisma, { sellingMode: 'by_section' });
    const { seats: places } = await createStandingSection(prisma, {
      eventId,
      name: 'Pit',
      places: 3,
    });
    const { seats } = await createSeatedSection(prisma, { eventId, name: 'Stand', rows: [1, 2] });
    async function availability(): Promise<boolean[]> {
      const { sections } = await getSeatMap(eventId);
      return sections.map(({ available }) => available);
    }

    await hold([...places.slice(1), ...seats.slice(0, -1)]);
    await expect(availability()).resolves.toEqual([true, true]);

    await hold(places);
    await expect(availability()).resolves.toEqual([false, true]);

    await hold(seats);
    await expect(availability()).resolves.toEqual([false, false]);

    const givenBack = [places[1]?.id ?? '', seats[1]?.id ?? ''];
    await prisma.seat.updateMany({
      where: { id: { in: givenBack } },
      data: { status: 'available', updatedBy: TEST_USER_ID },
    });
    await expect(availability()).resolves.toEqual([true, true]);
  });

  it('AC-24.4: a section without any place is not available', async () => {
    const { id: eventId } = await createEvent(prisma, { sellingMode: 'by_section' });
    await createStandingSection(prisma, { eventId, places: 0 });

    const { sections } = await getSeatMap(eventId);

    expect(sections.map(({ available }) => available)).toEqual([false]);
  });

  it('AC-24.5: answers a draft like an event that does not exist', async () => {
    const { id: eventId } = await createEvent(prisma, { status: 'draft' });
    await createSeatedSection(prisma, { eventId, name: DRAFT_SECTION, rows: [1] });

    const forDraft = expectProblem(await get(eventId), NOT_FOUND);
    const forUnknown = expectProblem(await get(UNKNOWN_ID), NOT_FOUND);

    expect({ ...forDraft, correlationId: '' }).toEqual({ ...forUnknown, correlationId: '' });
  });

  it('AC-24.5: refuses a text that is no ID', async () => {
    const { errors } = expectProblem(await get('abc'), INVALID);

    expect(errors).toEqual([{ field: 'eventId', message: 'must be a valid ID' }]);
  });

  it('AC-24.6: gives the sections of a draft to another module, with seats only if it is sold by seat', async () => {
    const service = app.get(SeatsService, { strict: false });
    const bySeat = await createEvent(prisma, { status: 'draft' });
    const bySection = await createEvent(prisma, { status: 'draft', sellingMode: 'by_section' });
    const stalls = await createSeatedSection(prisma, { eventId: bySeat.id, rows: [2] });
    const pit = await createStandingSection(prisma, { eventId: bySection.id, places: 2 });

    const withSeats = await service.listSections(bySeat);
    const withoutSeats = await service.listSections(bySection);

    const common = { name: 'Stalls', price: { amount: 500_000, currency: 'VND' }, available: true };
    expect(withSeats).toEqual([
      { ...common, id: stalls.id, seatingType: 'seated', seats: stalls.seats.map(publicSeat) },
    ]);
    expect(withoutSeats).toEqual([{ ...common, id: pit.id, seatingType: 'standing' }]);
  });

  it('AC-24.3, AC-24.5: no answer of this file holds a draft or a seat of an event sold by section', async () => {
    const output = answers.join('\n');
    const events = await prisma.event.findMany();
    const sections = await prisma.section.findMany({ include: { seats: true } });
    const seatIdsOf = (sellingMode: string): string[] =>
      sections
        .filter(({ eventId }) =>
          events.some(
            (event) =>
              event.id === eventId &&
              event.sellingMode === sellingMode &&
              event.status === 'published',
          ),
        )
        .flatMap(({ seats }) => seats.map(({ id }) => id));

    expect(seatIdsOf('by_seat').some((id) => output.includes(id))).toBe(true);
    expect(seatIdsOf('by_section').length).toBeGreaterThan(10);
    expect(seatIdsOf('by_section').filter((id) => output.includes(id))).toEqual([]);
    expect(output).not.toContain(DRAFT_SECTION);
  });
});
