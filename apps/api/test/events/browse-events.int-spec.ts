import type { Server } from 'node:http';

import type { INestApplication } from '@nestjs/common';
import type { components } from '@stagepass/contracts';
import request, { type Response } from 'supertest';

import { PrismaService } from '../../src/database/prisma.service.js';
import type { Event } from '../../src/generated/prisma/client.js';
import { startApp } from '../support/app.js';
import { startDatabase, type TestDatabase } from '../support/database.js';
import { createEvent, daysFromNow } from '../support/events.js';
import { expectProblem } from '../support/problem.js';

type EventPage = components['schemas']['EventPage'];

const UNKNOWN_ID = '6f1f0c5e-0b1c-4c55-9b6e-2f3d1f0a7c11';
const INVALID = { status: 400, code: 'VALIDATION_FAILED' };
const NOT_FOUND = { status: 404, code: 'NOT_FOUND' };
const DRAFT_NAME = 'Secret draft';

function inOrder(events: Event[]): string[] {
  return [...events]
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime() || (a.id < b.id ? -1 : 1))
    .map(({ id }) => id);
}

describe('browsing events (US-23)', () => {
  const answers: string[] = [];
  const organizerIds: string[] = [];
  let database: TestDatabase;
  let app: INestApplication<Server>;
  let prisma: PrismaService;

  beforeAll(async () => {
    database = await startDatabase();
    ({ app } = await startApp({ databaseUrl: database.url }));
    prisma = app.get(PrismaService, { strict: false });
  });

  beforeEach(async () => {
    await prisma.event.deleteMany();
  });

  afterEach(async () => {
    const events = await prisma.event.findMany();
    organizerIds.push(...events.map(({ organizerId }) => organizerId));
  });

  afterAll(async () => {
    await app.close();
    await database.stop();
  });

  async function get(path: string): Promise<Response> {
    const response = await request(app.getHttpServer()).get(path);
    answers.push(response.text);
    return response;
  }

  async function getPage(query = ''): Promise<EventPage> {
    const response = await get(`/events${query}`);
    expect(response.status).toBe(200);
    return response.body as EventPage;
  }

  /** Follows every answer to the next page, and calls `betweenPages` after the first one. */
  async function goThroughPages(
    limit: number,
    betweenPages?: () => Promise<unknown>,
  ): Promise<string[][]> {
    let page = await getPage(`?limit=${String(limit)}`);
    const pages = [page];
    await betweenPages?.();
    while (page.nextCursor !== null) {
      page = await getPage(`?limit=${String(limit)}&cursor=${page.nextCursor}`);
      pages.push(page);
    }
    return pages.map(({ items }) => items.map(({ id }) => id));
  }

  it('AC-23.1: lists upcoming events, the earliest first, with exactly their public details', async () => {
    const later = await createEvent(prisma, {
      name: 'Hòa nhạc <b>mùa hè</b>',
      startsAt: daysFromNow(30),
      sellingMode: 'by_section',
      maxSeatsPerOrder: 10,
    });
    const sooner = await createEvent(prisma, {
      startsAt: new Date('2099-01-01T19:30:00+07:00'),
      maxSeatsPerOrder: 1,
    });
    await prisma.event.update({ where: { id: later.id }, data: { startsAt: daysFromNow(2) } });

    const { items, nextCursor } = await getPage();

    expect(items.map(({ id }) => id)).toEqual([later.id, sooner.id]);
    expect(items[0]).toEqual({
      id: later.id,
      name: 'Hòa nhạc <b>mùa hè</b>',
      venue: 'Opera House',
      startsAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT[\d:.]+Z$/) as string,
      sellingMode: 'by_section',
      maxSeatsPerOrder: 10,
    });
    expect(items[1]).toMatchObject({
      startsAt: '2099-01-01T12:30:00.000Z',
      maxSeatsPerOrder: 1,
    });
    expect(nextCursor).toBeNull();
  });

  it('AC-23.1: answers with an empty list when nothing is coming up', async () => {
    await expect(getPage()).resolves.toEqual({ items: [], nextCursor: null });
  });

  it.each([0, 11])(
    'AC-23.1: the database refuses an event with %i seats per order',
    async (maxSeatsPerOrder) => {
      await expect(createEvent(prisma, { maxSeatsPerOrder })).rejects.toThrow(
        'events_max_seats_per_order_check',
      );
    },
  );

  it('AC-23.2: lists neither drafts nor events that have started', async () => {
    await createEvent(prisma, { name: DRAFT_NAME, status: 'draft' });
    await createEvent(prisma, { startsAt: new Date(Date.now() - 1000) });
    const upcoming = await createEvent(prisma);

    const { items } = await getPage();

    expect(items.map(({ id }) => id)).toEqual([upcoming.id]);
  });

  it('AC-23.3: every page size leads through all events once and in order', async () => {
    const sameMoment = daysFromNow(2);
    const starts = [
      daysFromNow(3),
      ...Array<Date>(4).fill(sameMoment),
      daysFromNow(1),
      daysFromNow(4),
    ];
    const events: Event[] = [];
    for (const startsAt of starts) {
      events.push(await createEvent(prisma, { startsAt }));
    }
    const expected = inOrder(events);

    for (let limit = 1; limit <= events.length; limit += 1) {
      const pages = await goThroughPages(limit);

      expect(pages.flat()).toEqual(expected);
      expect(pages).toHaveLength(Math.ceil(events.length / limit));
    }
  });

  it('AC-23.3: an event that is published in between disturbs none of the others', async () => {
    const events: Event[] = [];
    for (const days of [2, 3, 4, 5]) {
      events.push(await createEvent(prisma, { startsAt: daysFromNow(days) }));
    }
    let after: Event | undefined;

    const pages = await goThroughPages(2, async () => {
      await createEvent(prisma, { startsAt: daysFromNow(1) });
      after = await createEvent(prisma, { startsAt: daysFromNow(6) });
    });

    expect(pages.flat()).toEqual([...inOrder(events), after?.id]);
  });

  it('AC-23.3: a page holds 20 events by default', async () => {
    for (let count = 0; count < 21; count += 1) {
      await createEvent(prisma);
    }

    const { items, nextCursor } = await getPage();

    expect(items).toHaveLength(20);
    expect(nextCursor).not.toBeNull();
  });

  it('AC-23.3: starts from the beginning after a page whose events have started', async () => {
    const [first, second] = [
      await createEvent(prisma, { startsAt: daysFromNow(1) }),
      await createEvent(prisma, { startsAt: daysFromNow(2) }),
    ];
    const { nextCursor } = await getPage('?limit=1');
    await prisma.event.update({ where: { id: first.id }, data: { startsAt: daysFromNow(-1) } });
    const yearZero = Buffer.from(`0000-01-01T00:00:00.000Z/${UNKNOWN_ID}`).toString('base64url');

    const fromOldPage = await getPage(`?cursor=${String(nextCursor)}`);
    const fromYearZero = await getPage(`?cursor=${yearZero}`);

    expect(fromOldPage.items.map(({ id }) => id)).toEqual([second.id]);
    expect(fromYearZero.items.map(({ id }) => id)).toEqual([second.id]);
  });

  it.each([
    ['a page of 0', 'limit=0', ['limit']],
    ['a page of 101', 'limit=101', ['limit']],
    ['half an event', 'limit=1.5', ['limit']],
    ['a word', 'limit=twenty', ['limit']],
    ['a cursor that is none', 'cursor=page-two', ['cursor']],
    ['an unknown parameter', 'offset=17', ['offset']],
    [
      'three mistakes at once',
      'limit=101&cursor=page-two&offset=17',
      ['cursor', 'limit', 'offset'],
    ],
  ])('AC-23.4: refuses %s and names each wrong parameter', async (_case, query, fields) => {
    const response = await get(`/events?${query}`);

    const { errors } = expectProblem(response, INVALID);
    expect(errors?.map(({ field }) => field).sort()).toEqual(fields);
    for (const { message } of errors ?? []) {
      expect(message).not.toMatch(/101|1\.5|twenty|page-two|17/);
    }
  });

  it('AC-23.5: shows a published event as in the list, also after it has started', async () => {
    const { id } = await createEvent(prisma);
    const { items } = await getPage();

    const before = await get(`/events/${id}`);
    const startsAt = new Date(Date.now() - 1000);
    await prisma.event.update({ where: { id }, data: { startsAt } });
    const after = await get(`/events/${id}`);

    expect(before.status).toBe(200);
    expect(before.body).toEqual(items[0]);
    expect(after.status).toBe(200);
    expect(after.body).toEqual({ ...items[0], startsAt: startsAt.toISOString() });
  });

  it('AC-23.6: answers a draft like an event that does not exist', async () => {
    const draft = await createEvent(prisma, { name: DRAFT_NAME, status: 'draft' });

    const forDraft = expectProblem(await get(`/events/${draft.id}`), NOT_FOUND);
    const forUnknown = expectProblem(await get(`/events/${UNKNOWN_ID}`), NOT_FOUND);

    expect({ ...forDraft, correlationId: '' }).toEqual({ ...forUnknown, correlationId: '' });
  });

  it('AC-23.6: refuses a text that is no ID', async () => {
    const { errors } = expectProblem(await get('/events/abc'), INVALID);

    expect(errors).toEqual([{ field: 'eventId', message: 'must be a valid ID' }]);
  });

  it('AC-23.1, AC-23.2, AC-23.6: no answer of this file holds a draft or an organizer', () => {
    const output = answers.join('\n');

    // Control: published events are in the answers.
    expect(output).toContain('Spring concert');
    expect(output).not.toContain(DRAFT_NAME);
    expect(organizerIds.length).toBeGreaterThan(20);
    for (const organizerId of organizerIds) {
      expect(output).not.toContain(organizerId);
    }
  });
});
