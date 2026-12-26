import { jest } from '@jest/globals';

import { validationMessage } from '../common/validation/validation-messages.js';
import {
  CreateEventRequestSchema,
  EventParamsSchema,
  ListEventsQuerySchema,
} from './events.schemas.js';

describe('ListEventsQuerySchema', () => {
  it('AC-23.3: asks for 20 events when the caller names no number', () => {
    expect(ListEventsQuerySchema.parse({})).toEqual({ limit: 20 });
  });

  it.each(['1', '100'])('AC-23.3: accepts a page of %s', (limit) => {
    expect(ListEventsQuerySchema.parse({ limit })).toEqual({ limit: Number(limit) });
  });

  it.each(['0', '101', '-1', '1.5', '0x10', '1e1', ' 5', '', 'ten', ['1', '2']])(
    'AC-23.4: refuses a page of %p',
    (limit) => {
      const { error } = ListEventsQuerySchema.safeParse({ limit });

      expect(error?.issues.map(({ path }) => path)).toEqual([['limit']]);
    },
  );
});

describe('EventParamsSchema', () => {
  it('AC-23.5: accepts every ID that Postgres can store', () => {
    const eventId = '11111111-1111-1111-1111-111111111111';

    expect(EventParamsSchema.parse({ eventId })).toEqual({ eventId });
  });
});

describe('CreateEventRequestSchema', () => {
  const NOW = new Date('2027-01-01T12:00:00.000Z');
  const VALID = {
    name: 'Spring concert',
    venue: 'Opera House',
    startsAt: '2027-05-01T19:30:00+07:00',
    sellingMode: 'by_seat',
    maxSeatsPerOrder: 4,
  };

  beforeAll(() => {
    jest.useFakeTimers({ now: NOW });
  });

  afterAll(() => {
    jest.useRealTimers();
  });

  function invalidFields(change: object): string[] {
    const { error } = CreateEventRequestSchema.safeParse({ ...VALID, ...change });
    return error?.issues.map(({ path }) => path.join('.')) ?? [];
  }

  describe.each(['name', 'venue'])('%s', (field) => {
    it.each([
      ['1 character', 'a'],
      ['200 characters', 'a'.repeat(200)],
      ['200 emojis', '🎫'.repeat(200)],
      ['200 characters with the white space around them', 'a'.padStart(100).padEnd(200)],
    ])('AC-25.4: accepts %s', (_case, text) => {
      expect(invalidFields({ [field]: text })).toEqual([]);
    });

    it.each([
      ['no text', ''],
      ['only white space', ' \t\n\u2028 '],
      ['201 characters', 'a'.repeat(201)],
      ['201 emojis', '🎫'.repeat(201)],
      ['201 characters with the white space around them', 'a'.padEnd(201)],
      ['a line break', 'Spring\nconcert'],
      ['a line separator', 'Spring\u2028concert'],
      ['a tab', 'Spring\tconcert'],
      ['a NUL character', 'Spring\0concert'],
      ['half of a character', 'Spring \ud83c concert'],
      ['a number', 7],
    ])('AC-25.4: refuses %s, with one error', (_case, text) => {
      expect(invalidFields({ [field]: text })).toEqual([field]);
    });
  });

  it.each([1, 10])('AC-25.4: accepts %i seats per order', (maxSeatsPerOrder) => {
    expect(invalidFields({ maxSeatsPerOrder })).toEqual([]);
  });

  it.each([0, 11, -1, 1.5, '4', null])(
    'AC-25.4: refuses %p seats per order',
    (maxSeatsPerOrder) => {
      expect(invalidFields({ maxSeatsPerOrder })).toEqual(['maxSeatsPerOrder']);
    },
  );

  it.each([
    ['the next millisecond', '2027-01-01T12:00:00.001Z', '2027-01-01T12:00:00.001Z'],
    ['an offset', '2027-05-01T19:30:00+07:00', '2027-05-01T12:30:00.000Z'],
    ['more than milliseconds', '2027-05-01T12:30:00.1239Z', '2027-05-01T12:30:00.123Z'],
    ['the last moment of 9999', '9999-12-31T23:59:59.999Z', '9999-12-31T23:59:59.999Z'],
    ['the same with an offset', '9999-12-31T18:59:59.999-05:00', '9999-12-31T23:59:59.999Z'],
  ])('AC-25.5: accepts a start time with %s', (_case, startsAt, expected) => {
    expect(CreateEventRequestSchema.parse({ ...VALID, startsAt }).startsAt).toEqual(
      new Date(expected),
    );
  });

  it.each([
    ['is now', '2027-01-01T12:00:00.000Z'],
    ['is now, with an offset', '2027-01-01T19:00:00.000+07:00'],
    ['is long over', '1999-05-01T19:30:00Z'],
    ['has no offset', '2027-05-01T19:30:00'],
    ['has no seconds', '2027-05-01T19:30+07:00'],
    ['names a time zone', '2027-05-01T19:30:00[Asia/Ho_Chi_Minh]'],
    ['is only a day', '2027-05-01'],
    ['is a day that does not exist', '2027-02-30T19:30:00Z'],
    ['is in the year 10000 in UTC', '9999-12-31T19:00:00-05:00'],
    ['is a word', 'tomorrow'],
    ['is a number', 1809174600000],
  ])('AC-25.5: refuses a start time that %s, with one error', (_case, startsAt) => {
    expect(invalidFields({ startsAt })).toEqual(['startsAt']);
  });

  it.each([
    ['name', 'Spring\nconcert', 'must be one line of plain text'],
    ['startsAt', '1999-05-01T19:30:00Z', 'must be in the future'],
    ['startsAt', '9999-12-31T19:00:00-05:00', 'must not be later than the year 9999'],
  ])('AC-25.4, AC-25.5: says what is wrong with %s: %j', (field, value, message) => {
    const body = { ...VALID, [field]: value };

    const { error } = CreateEventRequestSchema.safeParse(body, { error: validationMessage });

    expect(error?.issues.map((issue) => issue.message)).toEqual([message]);
  });
});
