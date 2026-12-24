import { Injectable } from '@nestjs/common';
import argon2 from 'argon2';

// SEC-DATA-001: raise these only through a new ADR, and never lower them.
const HASH_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

@Injectable()
export class PasswordHasher {
  async hash(password: string): Promise<string> {
    // Devices send the same accented text as different code points (ADR 0004).
    return argon2.hash(password.normalize('NFC'), HASH_OPTIONS);
  }
}
