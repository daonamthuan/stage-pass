import type { components } from '@stagepass/contracts';

import { toMoney } from '../common/money.js';
import { type Seat, SeatStatus, type Section } from '../generated/prisma/client.js';

export type SeatMap = components['schemas']['SeatMap'];
export type SeatMapSection = components['schemas']['SeatMapSection'];
type SeatMapSeat = components['schemas']['SeatMapSeat'];

type ShownSeat = Pick<Seat, 'id' | 'row' | 'number' | 'status'>;
type ShownSection = Pick<Section, 'id' | 'name' | 'price' | 'seatingType'>;
export type SectionWithAvailability = ShownSection & { available: boolean };
export type SectionWithSeats = ShownSection & { seats: ShownSeat[] };

export function toSectionWithoutSeats(section: SectionWithAvailability): SeatMapSection {
  const { id, name, price, seatingType } = section;
  return {
    id,
    name,
    price: toMoney(price),
    seatingType,
    available: section.available,
  };
}

export function toSectionWithSeats(section: SectionWithSeats): SeatMapSection {
  const hasFreeSeat = section.seats.some(({ status }) => status === SeatStatus.available);
  return {
    ...toSectionWithoutSeats({ ...section, available: hasFreeSeat }),
    seats: section.seats.map(toSeat),
  };
}

function toSeat({ id, row, number, status }: ShownSeat): SeatMapSeat {
  if (row === null || number === null) {
    throw new Error(`Seat ${id} belongs to an event sold by seat but has no row and number.`);
  }
  return { id, row, number, status };
}
