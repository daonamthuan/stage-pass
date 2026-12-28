import { toSectionWithSeats } from './seat-map.js';

const SECTION = {
  id: '6f1f0c5e-0b1c-4c55-9b6e-2f3d1f0a7c11',
  name: 'Stalls',
  price: 500_000,
  seatingType: 'seated',
} as const;

describe('toSectionWithSeats', () => {
  it('AC-24.1: fails instead of leaving out a seat without a row and a number', () => {
    const seat = {
      id: '11111111-1111-1111-1111-111111111111',
      row: null,
      number: null,
      status: 'available',
    } as const;

    expect(() => toSectionWithSeats({ ...SECTION, seats: [seat] })).toThrow(seat.id);
  });
});
