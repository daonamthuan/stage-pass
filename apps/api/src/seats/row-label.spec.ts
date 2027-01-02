import { rowLabel } from './row-label.js';

describe('rowLabel', () => {
  it.each([
    [1, 'A'],
    [26, 'Z'],
    [27, 'AA'],
    [52, 'AZ'],
    [53, 'BA'],
    [200, 'GR'],
  ])('AC-29.1: row %i has the label %s', (position, label) => {
    expect(rowLabel(position)).toBe(label);
  });
});
