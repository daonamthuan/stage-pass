import { jest } from '@jest/globals';
import { Test } from '@nestjs/testing';

import { PasswordHasher } from './password-hasher.js';

const PASSWORD = 'correct horse battery staple';

describe('PasswordHasher (FR-004)', () => {
  let hasher: PasswordHasher;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ providers: [PasswordHasher] }).compile();
    await moduleRef.init();
    hasher = moduleRef.get(PasswordHasher);
  });

  it('hashes with argon2id, the research R1 parameters and a new salt each time', async () => {
    const [first, second] = await Promise.all([hasher.hash(PASSWORD), hasher.hash(PASSWORD)]);

    expect(first).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(second).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(first).not.toBe(second);
  });

  it('verifies the right password only', async () => {
    const hash = await hasher.hash(PASSWORD);

    await expect(hasher.verify(hash, PASSWORD)).resolves.toBe(true);
    await expect(hasher.verify(hash, `${PASSWORD} `)).resolves.toBe(false);
  });

  it.each([
    ['empty', ''],
    ['not a PHC string', 'not-a-hash'],
    ['without a digest', '$argon2id$v=19$m=19456,t=2,p=1$'],
    ['of another algorithm', '$2b$10$abcdefghijklmnopqrstuv'],
  ])('a stored hash that is %s verifies false', async (_case, hash) => {
    await expect(hasher.verify(hash, PASSWORD)).resolves.toBe(false);
  });

  it('verifyAgainstDummy costs a real verification', async () => {
    const verify = jest.spyOn(hasher, 'verify');

    await hasher.verifyAgainstDummy(PASSWORD);

    expect(verify).toHaveBeenCalledWith(
      expect.stringMatching(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$.+\$.+/),
      PASSWORD,
    );
  });

  it('verifyAgainstDummy is always false', async () => {
    await expect(hasher.verifyAgainstDummy(PASSWORD)).resolves.toBe(false);
    await expect(hasher.verifyAgainstDummy('')).resolves.toBe(false);
  });
});
