import { Body, Controller, Get, Param, Put } from '@nestjs/common';

import type { AuthenticatedUser } from '../auth/access/authenticated-user.js';
import { CurrentUser } from '../auth/access/current-user.decorator.js';
import { Roles } from '../auth/access/roles.decorator.js';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import type { UserAccount } from './user-account.js';
import {
  type RoleChangeParams,
  RoleChangeParamsSchema,
  type RoleChangeRequest,
  RoleChangeRequestSchema,
} from './users.schemas.js';
import { UsersService } from './users.service.js';

@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('me')
  async me(@CurrentUser() { userId }: AuthenticatedUser): Promise<UserAccount> {
    return this.users.getCurrentUser(userId);
  }

  @Roles('admin')
  @Put(':userId/role')
  async changeRole(
    @CurrentUser() actor: AuthenticatedUser,
    @Param(new ZodValidationPipe(RoleChangeParamsSchema)) { userId }: RoleChangeParams,
    @Body(new ZodValidationPipe(RoleChangeRequestSchema)) { role }: RoleChangeRequest,
  ): Promise<UserAccount> {
    return this.users.changeRole(actor.userId, userId, role);
  }
}
