import type { PipeTransform } from '@nestjs/common';
import type { z } from 'zod';

import { ValidationFailedException } from '../errors/problem.exception.js';
import type { FieldError } from '../errors/problem.js';
import { VALIDATION_MESSAGES, validationMessage } from './validation-messages.js';

function fieldPath(path: readonly PropertyKey[]): string {
  return path.map(String).join('.');
}

function toFieldErrors(issue: z.core.$ZodIssue): FieldError[] {
  if (issue.code === 'unrecognized_keys') {
    return issue.keys.map((key) => ({
      field: fieldPath([...issue.path, key]),
      message: issue.message,
    }));
  }
  return [{ field: fieldPath(issue.path), message: issue.message }];
}

function firstOfEachField(errors: readonly FieldError[]): [FieldError, ...FieldError[]] {
  const byField = new Map<string, FieldError>();
  for (const error of errors) {
    if (!byField.has(error.field)) {
      byField.set(error.field, error);
    }
  }
  const [first = { field: '', message: VALIDATION_MESSAGES.notValid }, ...rest] = byField.values();
  return [first, ...rest];
}

export class ZodValidationPipe<Output> implements PipeTransform<unknown, Output> {
  constructor(private readonly schema: z.ZodType<Output>) {}

  transform(value: unknown): Output {
    const result = this.schema.safeParse(value, { error: validationMessage });
    if (!result.success) {
      const errors = result.error.issues.flatMap(toFieldErrors);
      throw new ValidationFailedException(firstOfEachField(errors));
    }
    return result.data;
  }
}
