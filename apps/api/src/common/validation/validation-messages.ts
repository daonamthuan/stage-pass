import type { z } from 'zod';

/** Texts that no rule of a schema can give. */
export const VALIDATION_MESSAGES = {
  jsonObjectOrList: 'must be a valid JSON object or list',
  notValid: 'is not valid',
  postgresUrl: 'must be a postgresql:// URL with a host',
};

const TYPE_MESSAGES: Partial<Record<string, string>> = {
  string: 'must be a string',
  number: 'must be a number',
  int: 'must be a whole number',
  object: 'must be an object',
};

const LIMIT_UNITS: Partial<Record<string, string>> = {
  string: ' characters long',
  number: '',
  int: '',
};

function limitMessage(
  { origin, inclusive }: { origin: string; inclusive?: boolean | undefined },
  limit: string,
): string | undefined {
  const unit = LIMIT_UNITS[origin];
  return unit === undefined || inclusive !== true ? undefined : `must be ${limit}${unit}`;
}

/**
 * Pass it to `safeParse`, so that schemas declare only rules. A text that a rule brings itself wins,
 * and `undefined` keeps Zod's own. None of them repeats the value that was sent.
 */
export function validationMessage(issue: z.core.$ZodRawIssue): string | undefined {
  if (issue.code === 'invalid_type') {
    return issue.input === undefined ? 'is required' : TYPE_MESSAGES[issue.expected];
  }
  if (issue.code === 'too_small') {
    return limitMessage(issue, `at least ${String(issue.minimum)}`);
  }
  if (issue.code === 'too_big') {
    return limitMessage(issue, `at most ${String(issue.maximum)}`);
  }
  if (issue.code === 'invalid_value') {
    return `must be one of ${issue.values.map(String).join(', ')}`;
  }
  if (issue.code === 'invalid_format' && issue.format === 'email') {
    return 'must be a valid email address';
  }
  return issue.code === 'unrecognized_keys' ? 'is not allowed' : undefined;
}
