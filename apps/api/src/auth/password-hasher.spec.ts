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
});
