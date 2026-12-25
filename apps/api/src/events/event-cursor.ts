import { z } from 'zod';

import { VALIDATION_MESSAGES } from '../common/validation/validation-messages.js';

const SEPARATOR = '/';
const partsSchema = z.tuple([z.iso.datetime(), z.guid()]);

export interface EventCursor {
  startsAt: Date;
  id: string;
}

export function encodeEventCursor({ startsAt, id }: EventCursor): string {
  return Buffer.from([startsAt.toISOString(), id].join(SEPARATOR)).toString('base64url');
}

function decodeEventCursor(text: string): EventCursor | undefined {
  const parts = partsSchema.safeParse(
    Buffer.from(text, 'base64url').toString('utf8').split(SEPARATOR),
  );
  if (!parts.success) {
    return undefined;
  }
  const [startsAt, id] = parts.data;
  const cursor = { startsAt: new Date(startsAt), id };
  // Decoding skips characters that are not base64url, and dates have more than one spelling.
  return encodeEventCursor(cursor) === text ? cursor : undefined;
}

export const EventCursorSchema = z.string().transform((text, context): EventCursor => {
  const cursor = decodeEventCursor(text);
  if (cursor === undefined) {
    context.addIssue({ code: 'custom', message: VALIDATION_MESSAGES.notValid });
    return z.NEVER;
  }
  return cursor;
});
