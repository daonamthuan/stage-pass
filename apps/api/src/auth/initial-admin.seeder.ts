import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';

import { APP_CONFIG } from '../config/config.module.js';
import type { AppConfig, InitialAdminConfig } from '../config/env.schema.js';
import { normalizeEmail } from '../users/email.js';
import { UsersRepository } from '../users/users.repository.js';
import { PasswordHasher } from './password-hasher.js';

@Injectable()
export class InitialAdminSeeder implements OnApplicationBootstrap {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly users: UsersRepository,
    private readonly passwords: PasswordHasher,
    private readonly logger: PinoLogger,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const { initialAdmin } = this.config;
    if (initialAdmin === undefined) {
      return;
    }
    try {
      await this.seed(initialAdmin);
    } catch (error) {
      // Rethrowing would stop the API, and a dead database must not do that (research R9).
      this.logger.error(
        { err: error },
        'Could not ensure that the initial admin exists; restart the API once the database works',
      );
    }
  }

  private async seed(initialAdmin: InitialAdminConfig): Promise<void> {
    const email = normalizeEmail(initialAdmin.email);
    const passwordHash = await this.passwords.hash(initialAdmin.password);
    if (await this.users.createIfAbsent({ email, passwordHash, role: 'admin' })) {
      this.logger.info('Initial admin created');
      return;
    }
    const existing = await this.users.findByEmail(email);
    if (existing?.role !== 'admin') {
      this.logger.warn(
        'The initial admin email belongs to an account that is not an admin; it was not changed',
      );
    }
  }
}
