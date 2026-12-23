import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule, type JwtModuleOptions } from '@nestjs/jwt';

import { CLOCK } from '../common/clock.js';
import { SecurityEventsModule } from '../common/security-events/security-events.module.js';
import { APP_CONFIG } from '../config/config.module.js';
import type { AppConfig } from '../config/env.schema.js';
import { DatabaseModule } from '../database/database.module.js';
import { UsersModule } from '../users/users.module.js';
import { AccessTokenGuard } from './access/access-token.guard.js';
import { RolesGuard } from './access/roles.guard.js';
import { AuthController } from './auth.controller.js';
import { InitialAdminSeeder } from './initial-admin.seeder.js';
import { LoginService } from './login.service.js';
import { PasswordHasher } from './password-hasher.js';
import { RegistrationService } from './registration.service.js';
import { SessionsRepository } from './sessions/sessions.repository.js';
import { SessionsService } from './sessions/sessions.service.js';
import { AccessTokenService } from './tokens/access-token.service.js';

@Module({
  imports: [
    DatabaseModule,
    SecurityEventsModule,
    UsersModule,
    JwtModule.registerAsync({
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig): JwtModuleOptions => ({ secret: config.jwtAccessSecret }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    PasswordHasher,
    RegistrationService,
    LoginService,
    SessionsRepository,
    SessionsService,
    AccessTokenService,
    InitialAdminSeeder,
    { provide: CLOCK, useValue: (): Date => new Date() },
    // Guards run in this order: RolesGuard needs the identity that AccessTokenGuard attaches.
    { provide: APP_GUARD, useClass: AccessTokenGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AuthModule {}
