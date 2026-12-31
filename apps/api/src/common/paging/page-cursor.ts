import { z } from 'zod';

import { VALIDATION_MESSAGES } from '../validation/validation-messages.js';

const SEPARATOR = '/';
const partsSchema = z.tuple([z.iso.datetime(), z.guid()]);

/** Holds milliseconds: a list whose rows have microseconds would skip some without a sign. */
export interface PageCursor {
  time: Date;
  id: string;
}

export function encodePageCursor({ time, id }: PageCursor): string {
  return Buffer.from([time.toISOString(), id].join(SEPARATOR)).toString('base64url');
}

function decodePageCursor(text: string): PageCursor | undefined {
  const parts = partsSchema.safeParse(
    Buffer.from(text, 'base64url').toString('utf8').split(SEPARATOR),
  );
  if (!parts.success) {
    return undefined;
  }
  const [time, id] = parts.data;
  const cursor = { time: new Date(time), id };
  return encodePageCursor(cursor) === text ? cursor : undefined;
}

export const PageCursorSchema = z.string().transform((text, context): PageCursor => {
  const cursor = decodePageCursor(text);
  if (cursor === undefined) {
    context.addIssue({ code: 'custom', message: VALIDATION_MESSAGES.notValid });
    return z.NEVER;
  }
  return cursor;
});
