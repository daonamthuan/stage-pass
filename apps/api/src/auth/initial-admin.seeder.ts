import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';

import { APP_CONFIG } from '../config/config.module.js';
import type { AppConfig, InitialAdmin } from '../config/env.schema.js';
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
      this.logger.error(
        { err: error },
        'The initial admin could not be checked; a restart will try again',
      );
    }
  }

  private async seed({ email, password }: InitialAdmin): Promise<void> {
    const hash = await this.passwords.hash(password);
    if (await this.users.createIfAbsent({ email, password: hash, role: 'admin' })) {
      this.logger.info('Initial admin created');
      return;
    }
    const account = await this.users.findByEmail(email);
    if (account?.role !== 'admin') {
      this.logger.warn('The account of the initial admin is not an admin and was not changed');
    }
  }
}
