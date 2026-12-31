import { z } from 'zod';

export const EventParamsSchema = z.object({ eventId: z.guid() }).strict();
export type EventParams = z.infer<typeof EventParamsSchema>;
