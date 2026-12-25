import { jest } from '@jest/globals';
import argon2 from 'argon2';

import { PasswordHasher } from './password-hasher.js';

const PASSWORD = 'correct horse battery staple';

describe('PasswordHasher', () => {
  it('AC-07.5: hashes with the parameters of SEC-DATA-001 and a new salt each time', async () => {
    const hasher = new PasswordHasher();

    const [first, second] = await Promise.all([hasher.hash(PASSWORD), hasher.hash(PASSWORD)]);

    expect(first).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(second).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(first).not.toBe(second);
  });

  it('AC-07.7: keeps characters apart that only look alike (NFC, not NFKC)', async () => {
    const hash = await new PasswordHasher().hash('\uFB01nance-2026');

    await expect(argon2.verify(hash, 'finance-2026')).resolves.toBe(false);
  });

  it('AC-08.4: matches the same password in another Unicode form, and no other', async () => {
    const hasher = new PasswordHasher();
    const hash = await hasher.hash('mật khẩu 1'.normalize('NFD'));

    await expect(hasher.verify(hash, 'mật khẩu 1'.normalize('NFC'))).resolves.toBe(true);
    await expect(hasher.verify(hash, 'mat khau 1')).resolves.toBe(false);
  });

  it('AC-08.2: without a hash it still checks one, with the same parameters', async () => {
    const hasher = new PasswordHasher();
    await hasher.onModuleInit();
    const verify = jest.spyOn(argon2, 'verify');

    await expect(hasher.verify(undefined, PASSWORD)).resolves.toBe(false);

    expect(verify.mock.calls).toEqual([
      [expect.stringMatching(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/), PASSWORD],
    ]);
    verify.mockRestore();
  });
});
