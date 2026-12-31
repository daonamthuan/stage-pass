import { PageQuerySchema } from './page-query.js';

describe('PageQuerySchema', () => {
  it('AC-23.3, AC-30.2: asks for 20 entries when the caller names no number', () => {
    expect(PageQuerySchema.parse({})).toEqual({ limit: 20 });
  });

  it.each(['1', '100'])('AC-23.3, AC-30.2: accepts a page of %s', (limit) => {
    expect(PageQuerySchema.parse({ limit })).toEqual({ limit: Number(limit) });
  });

  it.each(['0', '101', '-1', '1.5', '0x10', '1e1', ' 5', '', 'ten', ['1', '2']])(
    'AC-23.4, AC-30.3: refuses a page of %p',
    (limit) => {
      const { error } = PageQuerySchema.safeParse({ limit });

      expect(error?.issues.map(({ path }) => path)).toEqual([['limit']]);
    },
  );
});
