import { pino } from 'pino';

import { REDACTED_PATHS } from './redacted-paths.js';

function logged(fields: object): string {
  let text = '';
  const write = (line: string): void => {
    text += line;
  };
  pino({ redact: REDACTED_PATHS }, { write }).info(fields);
  return text;
}

describe('REDACTED_PATHS', () => {
  it('AC-07.5: hides a password at the top level of a line and one level down', () => {
    const text = logged({ password: 'secret-1', user: { password: 'secret-2', kept: 'visible' } });

    expect(text).not.toContain('secret');
    expect(text).toContain('visible');
  });

  it.each(['accessToken', 'refreshToken'])(
    'AC-08.5: hides a field called %s at the top level of a line and one level down',
    (field) => {
      const text = logged({ [field]: 'secret-1', pair: { [field]: 'secret-2', kept: 'visible' } });

      expect(text).not.toContain('secret');
      expect(text).toContain('visible');
    },
  );

  it('AC-07.5: still hides the credentials in request headers', () => {
    const headers = { authorization: 'Bearer secret', cookie: 'secret', host: 'visible' };

    const text = logged({ req: { headers } });

    expect(text).not.toContain('secret');
    expect(text).toContain('visible');
  });
});
