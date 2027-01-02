import type { z } from 'zod';

export const VALIDATION_MESSAGES = {
  jsonObjectOrList: 'must be a valid JSON object or list',
  notValid: 'is not valid',
  notEmpty: 'must not be empty',
  wholeNumber: 'must be a whole number',
  postgresUrl: 'must be a postgresql:// URL with a host',
  plainTextLine: 'must be one line of plain text',
  inFuture: 'must be in the future',
  atLeastOneSeat: 'must name at least one seat',
  atMostSeats: (limit: number): string =>
    `must not name more seats than the limit of ${String(limit)}`,
  noSeatTwice: 'must not name a seat twice',
  atMostSeatsTogether: (limit: number): string =>
    `must not have more than ${String(limit)} seats together`,
  notStanding: 'must be seated in an event that is sold by seat',
  notSoldBySeat: 'must not be used for an event that is sold by section',
  notAfterYear: (year: number): string => `must not be later than the year ${String(year)}`,
  requiredWith: (variable: string): string => `is required when ${variable} is set`,
};

const TYPE_MESSAGES: Partial<Record<string, string>> = {
  string: 'must be a string',
  number: 'must be a number',
  int: VALIDATION_MESSAGES.wholeNumber,
  object: 'must be an object',
  array: 'must be a list',
};

const FORMAT_MESSAGES: Partial<Record<string, string>> = {
  email: 'must be a valid email address',
  guid: 'must be a valid ID',
  datetime: 'must be a date and time with an offset from UTC, such as 2027-05-01T19:30:00+07:00',
};

const LIMIT_UNITS: Partial<Record<string, string>> = {
  string: ' characters long',
  number: '',
  int: '',
  array: ' entries long',
};

function limitMessage(
  { origin, inclusive }: { origin: string; inclusive?: boolean | undefined },
  limit: string,
): string | undefined {
  const unit = LIMIT_UNITS[origin];
  return unit === undefined || inclusive !== true ? undefined : `must be ${limit}${unit}`;
}

function oneOf(values: readonly unknown[]): string {
  return `must be one of ${values.map(String).join(', ')}`;
}

function minimumMessage(issue: {
  origin: string;
  inclusive?: boolean | undefined;
  minimum: number | bigint;
}): string | undefined {
  return ['string', 'array'].includes(issue.origin) && issue.minimum === 1
    ? VALIDATION_MESSAGES.notEmpty
    : limitMessage(issue, `at least ${String(issue.minimum)}`);
}

export function validationMessage(issue: z.core.$ZodRawIssue): string | undefined {
  if (issue.code === 'invalid_type') {
    return issue.input === undefined ? 'is required' : TYPE_MESSAGES[issue.expected];
  }
  if (issue.code === 'too_small') {
    return minimumMessage(issue);
  }
  if (issue.code === 'too_big') {
    return limitMessage(issue, `at most ${String(issue.maximum)}`);
  }
  if (issue.code === 'invalid_value') {
    return oneOf(issue.values);
  }
  if (issue.code === 'invalid_union' && Array.isArray(issue.options)) {
    return oneOf(issue.options);
  }
  if (issue.code === 'invalid_format') {
    return FORMAT_MESSAGES[issue.format];
  }
  return issue.code === 'unrecognized_keys' ? 'is not allowed' : undefined;
}
