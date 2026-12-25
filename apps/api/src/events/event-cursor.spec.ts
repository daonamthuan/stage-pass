import { encodeEventCursor, EventCursorSchema } from './event-cursor.js';

const ID = '6f1f0c5e-0b1c-4c55-9b6e-2f3d1f0a7c11';
const TIME = '2027-05-01T19:30:00.123Z';

function encode(text: string): string {
  return Buffer.from(text).toString('base64url');
}

describe('event cursor', () => {
  it.each([ID, '11111111-1111-1111-1111-111111111111'])(
    'AC-23.3: keeps the start time to the millisecond, and the ID %s',
    (id) => {
      const cursor = { startsAt: new Date(TIME), id };

      expect(EventCursorSchema.parse(encodeEventCursor(cursor))).toEqual(cursor);
    },
  );

  it.each([
    ['nothing', ''],
    ['a text that is not base64url', '%%%'],
    ['a text without a second part', encode(TIME)],
    ['a third part', encode(`${TIME}/${ID}/more`)],
    ['no time', encode(`tomorrow/${ID}`)],
    ['a day that does not exist', encode(`2027-02-30T00:00:00Z/${ID}`)],
    ['no ID', encode(`${TIME}/42`)],
    ['a real cursor with more behind it', `${encode(`${TIME}/${ID}`)}==`],
    ['a time in another spelling', encode(`2027-05-01T19:30:00Z/${ID}`)],
  ])('AC-23.4: refuses %s and names no value', (_case, text) => {
    const { error } = EventCursorSchema.safeParse(text);

    expect(error?.issues).toEqual([{ code: 'custom', message: 'is not valid', path: [] }]);
  });
});
