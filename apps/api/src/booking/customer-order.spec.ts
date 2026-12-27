import { toCustomerOrder } from './customer-order.js';

const ORDER = {
  id: '6f1f0c5e-0b1c-4c55-9b6e-2f3d1f0a7c11',
  customerId: '11111111-1111-1111-1111-111111111111',
  eventId: '0d9a3a52-7a41-4f0b-8a55-0a4f3f1f9d22',
  status: 'held',
  createdAt: new Date('2027-05-01T12:30:00.123Z'),
} as const;

describe('toCustomerOrder', () => {
  it('AC-26.1: leaves out the row and the number of a standing place', () => {
    const place = {
      id: '22222222-2222-2222-2222-222222222222',
      row: null,
      number: null,
      sectionName: 'Pit',
      price: 500_000,
    };

    expect(toCustomerOrder(ORDER, [place])).toStrictEqual({
      id: ORDER.id,
      eventId: ORDER.eventId,
      status: 'held',
      createdAt: '2027-05-01T12:30:00.123Z',
      seats: [
        {
          seatId: place.id,
          sectionName: 'Pit',
          price: { amount: 500_000, currency: 'VND' },
        },
      ],
    });
  });
});
