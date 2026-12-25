import type { PrismaService } from '../../src/database/prisma.service.js';
import type { Prisma, Seat, Section } from '../../src/generated/prisma/client.js';

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

type SectionInput = Pick<Section, 'eventId'> & Partial<Pick<Section, 'name' | 'price'>>;
type SeatInput = Omit<Prisma.SeatUncheckedCreateInput, 'sectionId'>;

export function rowLabel(position: number): string {
  const letter = LETTERS.charAt((position - 1) % LETTERS.length);
  const rest = Math.floor((position - 1) / LETTERS.length);
  return rest === 0 ? letter : rowLabel(rest) + letter;
}

export async function createSeatedSection(
  prisma: PrismaService,
  { rows, ...section }: SectionInput & { rows: number[] },
): Promise<Section & { seats: Seat[] }> {
  const seats = rows.flatMap((count, index) =>
    Array.from({ length: count }, (_, seat) => ({
      row: rowLabel(index + 1),
      rowPosition: index + 1,
      number: seat + 1,
    })),
  );
  const seatsOutOfOrder = seats.reverse();
  return createSection(prisma, { ...section, seatingType: 'seated' }, seatsOutOfOrder);
}

export async function createStandingSection(
  prisma: PrismaService,
  { places, ...section }: SectionInput & { places: number },
): Promise<Section & { seats: Seat[] }> {
  const seats = Array.from({ length: places }, () => ({}));
  return createSection(prisma, { ...section, seatingType: 'standing' }, seats);
}

async function createSection(
  prisma: PrismaService,
  section: SectionInput & Pick<Section, 'seatingType'>,
  seats: SeatInput[],
): Promise<Section & { seats: Seat[] }> {
  return prisma.section.create({
    data: { name: 'Stalls', price: 500_000, ...section, seats: { create: seats } },
    include: { seats: { orderBy: [{ rowPosition: 'asc' }, { number: 'asc' }] } },
  });
}
