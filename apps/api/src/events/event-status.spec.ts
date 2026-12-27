import { assertStatusChange } from './event-status.js';

describe('assertStatusChange', () => {
  it('AC-27.1: allows a draft to be published', () => {
    expect(() => {
      assertStatusChange('draft', 'published');
    }).not.toThrow();
  });

  it.each([
    ['published', 'draft'],
    ['published', 'published'],
    ['draft', 'draft'],
  ] as const)('AC-27.2: refuses a change from %s to %s', (from, to) => {
    expect(() => {
      assertStatusChange(from, to);
    }).toThrow(`from ${from} to ${to}`);
  });
});
