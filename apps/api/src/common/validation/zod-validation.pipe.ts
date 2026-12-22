import type { PipeTransform } from '@nestjs/common';
import type { z } from 'zod';

import { ValidationFailedException } from '../errors/problem.exception.js';
import type { FieldError } from '../errors/problem.js';

function fieldPath(path: readonly PropertyKey[]): string {
  return path.map(String).join('.');
}

function toFieldErrors(issue: z.core.$ZodIssue): FieldError[] {
  if (issue.code === 'unrecognized_keys') {
    return issue.keys.map((key) => ({
      field: fieldPath([...issue.path, key]),
      message: 'is not allowed',
    }));
  }
  return [{ field: fieldPath(issue.path), message: issue.message }];
}

export class ZodValidationPipe<Output> implements PipeTransform<unknown, Output> {
  constructor(private readonly schema: z.ZodType<Output>) {}

  transform(value: unknown): Output {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      throw new ValidationFailedException(result.error.issues.flatMap(toFieldErrors));
    }
    return result.data;
  }
}
