import { Injectable } from '@nestjs/common';

import { UnauthorizedException } from '../common/errors/problem.exception.js';
import { toUserAccount, type UserAccount } from './user-account.js';
import { UsersRepository } from './users.repository.js';

@Injectable()
export class UsersService {
  constructor(private readonly users: UsersRepository) {}

  async getCurrentUser(userId: string): Promise<UserAccount> {
    const user = await this.users.findById(userId);
    if (user === null) {
      throw new UnauthorizedException();
    }
    return toUserAccount(user);
  }
}
