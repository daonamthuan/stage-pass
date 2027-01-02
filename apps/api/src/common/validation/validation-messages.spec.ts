import { z } from 'zod';

import { validationMessage } from './validation-messages.js';

function messagesOf(schema: z.ZodType, value: unknown): (string | undefined)[] {
  const { error } = schema.safeParse(value, { error: validationMessage });
  return error?.issues.map(({ message }) => message) ?? [];
}

describe('validationMessage', () => {
  it.each([
    ['is required', z.string(), undefined],
    ['must be a string', z.string(), 1],
    ['must be a number', z.number(), 'x9'],
    ['must be a whole number', z.int(), 1.5],
    ['must be an object', z.object({}), []],
    ['must be a list', z.array(z.string()), 'x9'],
    ['must be at least 3 characters long', z.string().min(3), 'x9'],
    ['must not be empty', z.string().min(1), ''],
    ['must be at most 1 characters long', z.string().max(1), 'x9'],
    ['must not be empty', z.array(z.string()).min(1), []],
    ['must be at most 1 entries long', z.array(z.string()).max(1), ['x9', 'x9']],
    ['must be at least 3', z.number().min(3), 2],
    ['must be at most 1', z.number().max(1), 2],
    ['must be a valid email address', z.email(), 'x9'],
    ['must be a valid ID', z.guid(), 'x9'],
    [
      'must be a date and time with an offset from UTC, such as 2027-05-01T19:30:00+07:00',
      z.iso.datetime({ offset: true }),
      'x9',
    ],
    ['must be one of on, off', z.enum(['on', 'off']), 'x9'],
    [
      'must be one of on, off',
      z.discriminatedUnion('x9', [
        z.object({ x9: z.literal('on') }),
        z.object({ x9: z.literal('off') }),
      ]),
      {},
    ],
    ['is not allowed', z.strictObject({}), { x9: 1 }],
  ])('AC-07.3: a rule needs no text of its own: %s', (message, schema, value) => {
    expect(messagesOf(schema, value)).toEqual([message]);
  });

  it('AC-07.3: prefers the text that a rule brings itself', () => {
    const schema = z.string().max(1, { error: 'is too long for a seat row' });

    expect(messagesOf(schema, 'AB')).toEqual(['is too long for a seat row']);
  });

  it.each([
    ['a limit that is not included', z.number().positive(), -77],
    ['a set that is too small', z.set(z.string()).min(77), new Set()],
    ['a format without a text of ours', z.uuid(), 'x9'],
  ])("AC-07.3: leaves %s to Zod's own text", (_case, schema, value) => {
    const [message] = messagesOf(schema, value);

    expect(message).toBe(schema.safeParse(value).error?.issues[0]?.message);
  });
});
