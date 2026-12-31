import { Injectable } from '@nestjs/common';

import { Role } from '../generated/prisma/client.js';
import { toUserAccount, type UserAccount } from '../users/user-account.js';
import { UsersRepository } from '../users/users.repository.js';
import type { RegisterRequest } from './auth.schemas.js';
import { PasswordHasher } from './password-hasher.js';

@Injectable()
export class RegistrationService {
  constructor(
    private readonly usersRepo: UsersRepository,
    private readonly passwordHasher: PasswordHasher,
  ) {}

  async register({ email, password }: RegisterRequest): Promise<UserAccount> {
    const hash = await this.passwordHasher.hash(password);
    return toUserAccount(
      await this.usersRepo.create({ email, password: hash, role: Role.customer }),
    );
  }
}
