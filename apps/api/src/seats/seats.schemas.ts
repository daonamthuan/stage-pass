import { z } from 'zod';

export const SeatMapParamsSchema = z.object({ eventId: z.guid() }).strict();
export type SeatMapParams = z.infer<typeof SeatMapParamsSchema>;
