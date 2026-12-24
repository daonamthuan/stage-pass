import { z } from 'zod';

import { ValidationFailedException } from '../errors/problem.exception.js';
import type { FieldError } from '../errors/problem.js';
import { ZodValidationPipe } from './zod-validation.pipe.js';

const schema = z
  .object({
    email: z.string().trim().min(5).includes('@'),
    address: z.object({ city: z.string() }).strict(),
    tags: z.array(z.string()),
  })
  .strict();
const VALID = { email: 'ana@example.com', address: { city: 'Hue' }, tags: ['vip'] };

function errorsOf(value: unknown): FieldError[] {
  try {
    new ZodValidationPipe(schema).transform(value);
  } catch (error) {
    if (error instanceof ValidationFailedException) {
      return error.problem.errors ?? [];
    }
    throw error;
  }
  throw new Error('Expected the pipe to throw.');
}

function invalidFieldsOf(value: unknown): string[] {
  return errorsOf(value).map(({ field }) => field);
}

describe('ZodValidationPipe', () => {
  it('AC-06.4: returns the parsed value, not the raw one', () => {
    const raw = { ...VALID, email: ' ana@example.com ' };

    expect(new ZodValidationPipe(schema).transform(raw)).toEqual(VALID);
  });

  it('AC-06.4: names invalid fields inside objects and lists by their path', () => {
    const value = { ...VALID, address: { city: 1 }, tags: ['ok', 2] };

    expect(invalidFieldsOf(value)).toEqual(['address.city', 'tags.1']);
  });

  it('AC-06.4: names each unknown field on its own, at any depth', () => {
    const value = { ...VALID, role: 'admin', plan: 'gold', address: { city: 'Hue', zip: '1' } };

    expect(invalidFieldsOf(value).sort()).toEqual(['address.zip', 'plan', 'role']);
  });

  it('AC-06.4: names a field that breaks two rules only once', () => {
    const email = 'ana';
    expect(schema.shape.email.safeParse(email).error?.issues).toHaveLength(2);

    expect(invalidFieldsOf({ ...VALID, email })).toEqual(['email']);
  });

  it('AC-07.3: gives each broken rule its text, although the schema has none', () => {
    expect(errorsOf({ email: 'ana@example.com', address: {}, tags: ['vip'], role: 1 })).toEqual([
      { field: 'address.city', message: 'is required' },
      { field: 'role', message: 'is not allowed' },
    ]);
  });

  it.each([undefined, null, 'text', []])(
    'AC-06.4: reports %j as an invalid whole body',
    (value) => {
      expect(invalidFieldsOf(value)).toEqual(['']);
    },
  );
});
