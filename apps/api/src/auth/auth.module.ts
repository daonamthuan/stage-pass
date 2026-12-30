import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule, type JwtModuleOptions } from '@nestjs/jwt';

import { SecurityEventsModule } from '../common/security-events/security-events.module.js';
import { APP_CONFIG } from '../config/config.module.js';
import type { AppConfig } from '../config/env.schema.js';
import { DatabaseModule } from '../database/database.module.js';
import { UsersModule } from '../users/users.module.js';
import { AccessTokenGuard } from './access-token.guard.js';
import { AuthController } from './auth.controller.js';
import { InitialAdminSeeder } from './initial-admin.seeder.js';
import { LoginService } from './login.service.js';
import { LogoutService } from './logout.service.js';
import { PasswordHasher } from './password-hasher.js';
import { RefreshService } from './refresh.service.js';
import { RegistrationService } from './registration.service.js';
import { RolesGuard } from './roles.guard.js';
import { SessionsRepository } from './sessions/sessions.repository.js';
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
    RefreshService,
    LogoutService,
    SessionsRepository,
    AccessTokenService,
    InitialAdminSeeder,
    { provide: APP_GUARD, useClass: AccessTokenGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AuthModule {}
