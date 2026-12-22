import { Controller, Get } from '@nestjs/common';

import type { AuthenticatedUser } from '../auth/access/authenticated-user.js';
import { CurrentUser } from '../auth/access/current-user.decorator.js';
import type { UserAccount } from './user-account.js';
import { UsersService } from './users.service.js';

@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('me')
  async me(@CurrentUser() { userId }: AuthenticatedUser): Promise<UserAccount> {
    return this.users.getCurrentUser(userId);
  }
}
