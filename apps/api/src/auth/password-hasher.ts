import { randomBytes } from 'node:crypto';

import { Injectable, type OnModuleInit } from '@nestjs/common';
import argon2 from 'argon2';

// SEC-DATA-001: raise these only through a new ADR, and never lower them.
const HASH_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

const UNKNOWABLE_PASSWORD_BYTES = 32;

// Devices send the same accented text as different code points (ADR 0004).
function normalize(password: string): string {
  return password.normalize('NFC');
}

@Injectable()
export class PasswordHasher implements OnModuleInit {
  private decoyHash = '';

  async onModuleInit(): Promise<void> {
    this.decoyHash = await this.hash(randomBytes(UNKNOWABLE_PASSWORD_BYTES).toString('base64'));
  }

  async hash(password: string): Promise<string> {
    return argon2.hash(normalize(password), HASH_OPTIONS);
  }

  /** Without a hash it does the same work and fails, so the time does not tell the two apart. */
  async verify(hash: string | undefined, password: string): Promise<boolean> {
    const isMatch = await argon2.verify(hash ?? this.decoyHash, normalize(password));
    return hash !== undefined && isMatch;
  }
}
