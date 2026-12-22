import { Injectable } from '@nestjs/common';

import { toUserAccount, type UserAccount } from '../users/user-account.js';
import { UsersRepository } from '../users/users.repository.js';
import type { RegisterRequest } from './auth.schemas.js';
import { PasswordHasher } from './password-hasher.js';

@Injectable()
export class RegistrationService {
  constructor(
    private readonly users: UsersRepository,
    private readonly passwords: PasswordHasher,
  ) {}

  async register({ email, password }: RegisterRequest): Promise<UserAccount> {
    const passwordHash = await this.passwords.hash(password);
    return toUserAccount(await this.users.create({ email, passwordHash, role: 'customer' }));
  }
}
