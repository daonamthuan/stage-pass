import { z } from 'zod';

import { ValidationFailedException } from '../errors/problem.exception.js';
import type { FieldError } from '../errors/problem.js';
import { ZodValidationPipe } from './zod-validation.pipe.js';

const schema = z
  .object({
    email: z.string().trim().min(3),
    address: z.object({ city: z.string() }).strict(),
    tags: z.array(z.string()),
  })
  .strict();
const VALID = { email: 'ana@example.com', address: { city: 'Hue' }, tags: ['vip'] };

function errorsFor(value: unknown): FieldError[] {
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

describe('ZodValidationPipe (research R6)', () => {
  it('R6: returns the parsed value, not the raw one', () => {
    const parsed = new ZodValidationPipe(schema).transform({
      ...VALID,
      email: ' ana@example.com ',
    });

    expect(parsed).toEqual(VALID);
  });

  it('R6: names every invalid field by its dotted path, one error each', () => {
    const errors = errorsFor({ email: 'a', address: { city: 1 }, tags: ['ok', 2] });

    expect(errors.map((error) => error.field)).toEqual(['email', 'address.city', 'tags.1']);
    expect(errors.every((error) => error.message !== '')).toBe(true);
  });

  it('R6: names each unknown key as its own field, at any depth', () => {
    const errors = errorsFor({
      ...VALID,
      role: 'admin',
      isAdmin: true,
      address: { city: 'Hue', zip: '1' },
    });

    expect(errors.map((error) => error.field).sort()).toEqual(['address.zip', 'isAdmin', 'role']);
  });

  it.each([undefined, null, 'text', []])('R6: reports %j as an invalid whole body', (value) => {
    expect(errorsFor(value).map((error) => error.field)).toEqual(['']);
  });

  it('R6: never repeats the rejected value', () => {
    const errors = errorsFor({ ...VALID, email: 'x9', tags: 'hunter2' });

    expect(JSON.stringify(errors)).not.toMatch(/x9|hunter2/);
  });
});
