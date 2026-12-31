import { randomUUID } from 'node:crypto';

import { Injectable } from '@nestjs/common';

import { ERROR_MESSAGES } from '../common/errors/error-messages.js';
import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '../common/errors/problem.exception.js';
import { PrismaService } from '../database/prisma.service.js';
import { Prisma, Role, type User } from '../generated/prisma/client.js';

const UNIQUE_VIOLATION = 'P2002';

/** Every write that can take an admin away must take it: two at once could remove the last. */
const ROLE_CHANGE_LOCK = 10;

/**
 * Set here because a database can have another default: with `REPEATABLE READ`, a change that
 * waited for the lock would still read the old roles.
 */
const ROLE_CHANGE_ISOLATION = { isolationLevel: 'ReadCommitted' } as const;

export interface NewUser {
  email: string;
  password: string;
  role: Role;
}

export interface RoleChange {
  adminId: string;
  userId: string;
  role: Role;
}

export interface UserWithOldRole {
  user: User;
  oldRole: Role;
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === UNIQUE_VIOLATION;
}

@Injectable()
export class UsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { email } });
  }

  async findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }

  async create(user: NewUser): Promise<User> {
    const id = randomUUID();
    try {
      return await this.prisma.user.create({
        data: { ...user, id, createdBy: id, updatedBy: id },
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          ERROR_MESSAGES.emailAlreadyRegistered,
          'EMAIL_ALREADY_REGISTERED',
        );
      }
      throw error;
    }
  }

  async createIfAbsent(user: NewUser): Promise<boolean> {
    const id = randomUUID();
    const { count } = await this.prisma.user.createMany({
      data: { ...user, id, createdBy: id, updatedBy: id },
      skipDuplicates: true,
    });
    return count === 1;
  }

  async changeRole({ adminId, userId, role }: RoleChange): Promise<UserWithOldRole> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ROLE_CHANGE_LOCK})`;
      const admin = await tx.user.findUnique({ where: { id: adminId } });
      // The guard knows only the role in the token, which a former admin has for up to 15 minutes.
      if (admin?.role !== Role.admin) {
        throw new ForbiddenException();
      }
      const user = await tx.user.findUnique({ where: { id: userId } });
      if (user === null) {
        throw new NotFoundException();
      }
      const { id, role: oldRole } = user;
      if (role === oldRole) {
        return { user, oldRole };
      }
      const isOnlyAdmin =
        oldRole === Role.admin &&
        (await tx.user.count({ where: { role: Role.admin, id: { not: id } } })) === 0;
      if (isOnlyAdmin) {
        throw new ConflictException(ERROR_MESSAGES.lastAdmin, 'LAST_ADMIN');
      }
      const changedUser = await tx.user.update({
        where: { id },
        data: { role, updatedBy: adminId },
      });
      return { user: changedUser, oldRole };
    }, ROLE_CHANGE_ISOLATION);
  }
}
