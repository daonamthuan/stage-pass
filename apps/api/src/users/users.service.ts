import { Injectable } from '@nestjs/common';

import { UnauthorizedException } from '../common/errors/problem.exception.js';
import { SecurityEventLogger } from '../common/security-events/security-event.logger.js';
import type { Role } from './role.js';
import { toUserAccount, type UserAccount } from './user-account.js';
import { UsersRepository } from './users.repository.js';

@Injectable()
export class UsersService {
  constructor(
    private readonly users: UsersRepository,
    private readonly events: SecurityEventLogger,
  ) {}

  async getCurrentUser(userId: string): Promise<UserAccount> {
    const user = await this.users.findById(userId);
    if (user === null) {
      throw new UnauthorizedException();
    }
    return toUserAccount(user);
  }

  async changeRole(actorId: string, userId: string, newRole: Role): Promise<UserAccount> {
    const { user, oldRole } = await this.users.changeRole(actorId, userId, newRole);
    if (oldRole !== newRole) {
      this.events.roleChanged({ actorId, userId: user.id, oldRole, newRole });
    }
    return toUserAccount(user);
  }
}
