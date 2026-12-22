import { randomBytes } from 'node:crypto';

import { Injectable, type OnModuleInit } from '@nestjs/common';
import argon2 from 'argon2';

// OWASP's minimum for argon2id (research R1). Measure SC-009 again after changing it.
const HASH_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

const ARGON2ID_HASH = /^\$argon2id\$v=\d+\$m=\d+,t=\d+,p=\d+\$[A-Za-z0-9+/]+\$[A-Za-z0-9+/]+$/;

/** Devices send the same accented text as different code points (research R6). */
function normalize(password: string): string {
  return password.normalize('NFC');
}

@Injectable()
export class PasswordHasher implements OnModuleInit {
  private dummyHash = '';

  async onModuleInit(): Promise<void> {
    this.dummyHash = await this.hash(randomBytes(32).toString('base64'));
  }

  async hash(password: string): Promise<string> {
    return argon2.hash(normalize(password), HASH_OPTIONS);
  }

  async verify(hash: string, password: string): Promise<boolean> {
    // argon2 throws on a malformed hash; checking first keeps its real failures visible.
    return ARGON2ID_HASH.test(hash) && argon2.verify(hash, normalize(password));
  }

  /** Makes an unknown email take as long as a wrong password (research R13). */
  async verifyAgainstDummy(password: string): Promise<false> {
    await this.verify(this.dummyHash, password);
    return false;
  }
}
