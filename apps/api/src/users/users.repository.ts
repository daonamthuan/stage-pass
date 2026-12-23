import { Injectable } from '@nestjs/common';

import {
  EmailAlreadyRegisteredException,
  ForbiddenException,
  LastAdminException,
  NotFoundException,
} from '../common/errors/problem.exception.js';
import { PrismaService } from '../database/prisma.service.js';
import { Prisma, type User } from '../generated/prisma/client.js';
import type { Role } from './role.js';

const UNIQUE_VIOLATION = 'P2002';

/** Any fixed number works, as long as no other advisory lock uses it. */
const ROLE_CHANGE_LOCK = 2_002;

export interface NewUser {
  email: string;
  passwordHash: string;
  role: Role;
}

export interface RoleChange {
  user: User;
  oldRole: Role;
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === UNIQUE_VIOLATION;
}

async function isAdmin(tx: Prisma.TransactionClient, userId: string): Promise<boolean> {
  const user = await tx.user.findUnique({ where: { id: userId } });
  return user?.role === 'admin';
}

async function hasOtherAdmin(tx: Prisma.TransactionClient, userId: string): Promise<boolean> {
  const other = await tx.user.findFirst({ where: { role: 'admin', id: { not: userId } } });
  return other !== null;
}

@Injectable()
export class UsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(user: NewUser): Promise<User> {
    try {
      return await this.prisma.user.create({ data: user });
    } catch (error) {
      // The email is the only unique value a caller supplies.
      if (isUniqueViolation(error)) {
        throw new EmailAlreadyRegisteredException();
      }
      throw error;
    }
  }

  /** Never changes an existing account; returns whether it created one. */
  async createIfAbsent(user: NewUser): Promise<boolean> {
    const { count } = await this.prisma.user.createMany({ data: user, skipDuplicates: true });
    return count === 1;
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { email } });
  }

  async findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }

  /** Role changes run one at a time, so parallel ones cannot remove the last admin (research R8). */
  async changeRole(actorId: string, userId: string, role: Role): Promise<RoleChange> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ROLE_CHANGE_LOCK})`;
      // A demoted admin's token still says admin for up to 15 minutes (AC-02.28).
      if (!(await isAdmin(tx, actorId))) {
        throw new ForbiddenException();
      }
      const user = await tx.user.findUnique({ where: { id: userId } });
      if (user === null) {
        throw new NotFoundException();
      }
      const { role: oldRole } = user;
      if (oldRole === role) {
        return { user, oldRole };
      }
      if (oldRole === 'admin' && !(await hasOtherAdmin(tx, userId))) {
        throw new LastAdminException();
      }
      return { user: await tx.user.update({ where: { id: userId }, data: { role } }), oldRole };
    });
  }
}
