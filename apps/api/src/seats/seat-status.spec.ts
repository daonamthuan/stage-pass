import { SeatStatus } from '../generated/prisma/client.js';
import { canChangeSeatStatus } from './seat-status.js';

describe('canChangeSeatStatus', () => {
  it('AC-26.3: only an available seat can become held, and nothing else can change', () => {
    const statuses = Object.values(SeatStatus);
    const allowed = statuses.flatMap((from) =>
      statuses.filter((to) => canChangeSeatStatus(from, to)).map((to) => `${from} to ${to}`),
    );

    expect(allowed).toEqual(['available to held']);
  });
});
