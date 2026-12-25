import { Injectable } from '@nestjs/common';

import { UnauthorizedException } from '../common/errors/problem.exception.js';
import { SecurityEventLogger } from '../common/security-events/security-event.logger.js';
import { toUserAccount, type UserAccount } from './user-account.js';
import { type RoleChange, UsersRepository } from './users.repository.js';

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

  async changeRole(change: RoleChange): Promise<UserAccount> {
    const { user, oldRole } = await this.users.changeRole(change);
    if (user.role !== oldRole) {
      this.events.roleChanged({
        adminId: change.adminId,
        userId: user.id,
        oldRole,
        newRole: user.role,
      });
    }
    return toUserAccount(user);
  }
}
