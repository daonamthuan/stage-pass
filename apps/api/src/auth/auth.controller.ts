import { Body, Controller, Header, HttpCode, HttpStatus, Post } from '@nestjs/common';

import type { AuthenticatedUser } from '../common/access/authenticated-user.js';
import { CurrentUser } from '../common/access/current-user.decorator.js';
import { Public } from '../common/access/public.decorator.js';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import type { UserAccount } from '../users/user-account.js';
import {
  type LoginRequest,
  LoginRequestSchema,
  type LogoutRequest,
  LogoutRequestSchema,
  type RefreshRequest,
  RefreshRequestSchema,
  type RegisterRequest,
  RegisterRequestSchema,
} from './auth.schemas.js';
import { LoginService } from './login.service.js';
import { LogoutService } from './logout.service.js';
import { RefreshService } from './refresh.service.js';
import { RegistrationService } from './registration.service.js';
import type { TokenPair } from './tokens/token-pair.js';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly registrationService: RegistrationService,
    private readonly loginService: LoginService,
    private readonly refreshService: RefreshService,
    private readonly logoutService: LogoutService,
  ) {}

  @Public()
  @Post('register')
  async register(
    @Body(new ZodValidationPipe(RegisterRequestSchema)) body: RegisterRequest,
  ): Promise<UserAccount> {
    return this.registrationService.register(body);
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async logIn(
    @Body(new ZodValidationPipe(LoginRequestSchema)) body: LoginRequest,
  ): Promise<TokenPair> {
    return this.loginService.logIn(body);
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async refreshTokens(
    @Body(new ZodValidationPipe(RefreshRequestSchema)) body: RefreshRequest,
  ): Promise<TokenPair> {
    return this.refreshService.refreshTokens(body);
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logOut(
    @Body(new ZodValidationPipe(LogoutRequestSchema)) body: LogoutRequest,
  ): Promise<void> {
    await this.logoutService.logOut(body);
  }

  @Post('logout-all')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logOutEverywhere(@CurrentUser() user: AuthenticatedUser): Promise<void> {
    await this.logoutService.logOutEverywhere(user);
  }
}
