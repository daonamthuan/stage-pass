import { Body, Controller, Get, Param, Put } from '@nestjs/common';

import type { AuthenticatedUser } from '../common/access/authenticated-user.js';
import { CurrentUser } from '../common/access/current-user.decorator.js';
import { Roles } from '../common/access/roles.decorator.js';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import { Role } from '../generated/prisma/client.js';
import type { UserAccount } from './user-account.js';
import {
  type ChangeRoleParams,
  ChangeRoleParamsSchema,
  type ChangeRoleRequest,
  ChangeRoleRequestSchema,
} from './users.schemas.js';
import { UsersService } from './users.service.js';

@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  async me(@CurrentUser() { userId }: AuthenticatedUser): Promise<UserAccount> {
    return this.usersService.getCurrentUser(userId);
  }

  @Roles(Role.admin)
  @Put(':userId/role')
  async changeRole(
    @CurrentUser() { userId: adminId }: AuthenticatedUser,
    @Param(new ZodValidationPipe(ChangeRoleParamsSchema)) { userId }: ChangeRoleParams,
    @Body(new ZodValidationPipe(ChangeRoleRequestSchema)) { role }: ChangeRoleRequest,
  ): Promise<UserAccount> {
    return this.usersService.changeRole({ adminId, userId, role });
  }
}
