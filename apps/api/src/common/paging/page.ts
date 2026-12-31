import { encodePageCursor } from './page-cursor.js';

export interface Page<Entry> {
  items: Entry[];
  nextCursor: string | null;
}

/** `found` holds one entry more than the page if there is another page. */
export function cutPage<Entry extends { id: string }>(
  found: Entry[],
  limit: number,
  timeOf: (entry: Entry) => Date,
): Page<Entry> {
  const items = found.slice(0, limit);
  const last = items.at(-1);
  const hasNextPage = found.length > limit && last !== undefined;
  return {
    items,
    nextCursor: hasNextPage ? encodePageCursor({ time: timeOf(last), id: last.id }) : null,
  };
}
