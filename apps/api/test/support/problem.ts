import type { Response } from 'supertest';

import type { Problem } from '../../src/common/errors/problem.js';
import { CORRELATION_HEADER } from '../../src/logging/correlation-id.js';

const NON_EMPTY = /./;

/** The one check of the format that every error answer goes through (feature 006, SC-001). */
export function expectProblem(
  response: Response,
  { status, code }: Pick<Problem, 'status' | 'code'>,
): Problem {
  const problem = response.body as Problem;
  const hasErrors = code === 'VALIDATION_FAILED';

  expect(response.status).toBe(status);
  expect(response.headers['content-type']).toMatch(/^application\/problem\+json(;|$)/);
  expect(response.headers[CORRELATION_HEADER]).toMatch(NON_EMPTY);
  expect(problem).toEqual({
    status,
    title: expect.stringMatching(NON_EMPTY) as string,
    code,
    correlationId: response.headers[CORRELATION_HEADER],
    ...(hasErrors && { errors: expect.any(Array) as unknown[] }),
  });

  const errors = problem.errors ?? [];
  expect(errors.length > 0).toBe(hasErrors);
  for (const error of errors) {
    expect(error).toEqual({
      field: expect.any(String) as string,
      message: expect.stringMatching(NON_EMPTY) as string,
    });
  }
  expect(new Set(errors.map(({ field }) => field)).size).toBe(errors.length);
  return problem;
}
