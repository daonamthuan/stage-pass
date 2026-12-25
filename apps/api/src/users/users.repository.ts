import { Injectable } from '@nestjs/common';

import { EmailAlreadyRegisteredException } from '../common/errors/problem.exception.js';
import { PrismaService } from '../database/prisma.service.js';
import { Prisma, type Role, type User } from '../generated/prisma/client.js';

const UNIQUE_VIOLATION = 'P2002';

export interface NewUser {
  email: string;
  password: string;
  role: Role;
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === UNIQUE_VIOLATION;
}

@Injectable()
export class UsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Expects a normalized address. */
  async findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { email } });
  }

  async findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }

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
}
