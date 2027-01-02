const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export function rowLabel(position: number): string {
  const letter = LETTERS.charAt((position - 1) % LETTERS.length);
  const rest = Math.floor((position - 1) / LETTERS.length);
  return rest === 0 ? letter : rowLabel(rest) + letter;
}
