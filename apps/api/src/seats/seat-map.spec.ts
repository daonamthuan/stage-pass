import type { Seat } from '../generated/prisma/client.js';
import { toSectionWithSeats } from './seat-map.js';

const SECTION = {
  id: '6f1f0c5e-0b1c-4c55-9b6e-2f3d1f0a7c11',
  eventId: '0d9a3a52-7a41-4f0b-8a55-0a4f3f1f9d22',
  name: 'Stalls',
  price: 500_000,
  seatingType: 'seated',
} as const;

describe('toSectionWithSeats', () => {
  it('AC-24.1: fails instead of leaving out a seat without a row and a number', () => {
    const seat: Seat = {
      id: '11111111-1111-1111-1111-111111111111',
      sectionId: SECTION.id,
      row: null,
      rowPosition: null,
      number: null,
      status: 'available',
    };

    expect(() => toSectionWithSeats({ ...SECTION, seats: [seat] })).toThrow(seat.id);
  });
});
