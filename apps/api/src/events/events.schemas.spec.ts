import { EventParamsSchema, ListEventsQuerySchema } from './events.schemas.js';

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
