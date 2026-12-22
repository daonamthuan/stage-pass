import { pino } from 'pino';

import { REDACTED_PATHS } from './redacted-paths.js';

function logged(fields: object): string {
  let output = '';
  const logger = pino(
    { redact: [...REDACTED_PATHS] },
    {
      write: (line: string) => {
        output += line;
      },
    },
  );
  logger.info(fields);
  return output;
}

describe('REDACTED_PATHS (SEC-LOG-001)', () => {
  it.each(['password', 'passwordHash', 'refreshToken', 'accessToken'])(
    'SEC-LOG-001: hides %s at the top level of a line and one level down',
    (key) => {
      const output = logged({ [key]: 'leaky-1', body: { [key]: 'leaky-2', kept: 'visible' } });

      expect(output).not.toContain('leaky');
      expect(output).toContain('visible');
    },
  );

  it('SEC-LOG-001: hides the credentials in request headers', () => {
    const headers = { authorization: 'Bearer leaky', cookie: 'leaky', host: 'visible' };

    const output = logged({ req: { headers } });

    expect(output).not.toContain('leaky');
    expect(output).toContain('visible');
  });
});
