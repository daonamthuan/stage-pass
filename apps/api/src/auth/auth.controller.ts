import { Body, Controller, Header, HttpCode, HttpStatus, Post } from '@nestjs/common';

import { Public } from '../common/access/public.decorator.js';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import type { UserAccount } from '../users/user-account.js';
import {
  type LoginRequest,
  LoginRequestSchema,
  type RegisterRequest,
  RegisterRequestSchema,
} from './auth.schemas.js';
import { LoginService } from './login.service.js';
import { RegistrationService } from './registration.service.js';
import type { TokenPair } from './tokens/token-pair.js';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly registration: RegistrationService,
    private readonly login: LoginService,
  ) {}

  @Public()
  @Post('register')
  async register(
    @Body(new ZodValidationPipe(RegisterRequestSchema)) body: RegisterRequest,
  ): Promise<UserAccount> {
    return this.registration.register(body);
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async logIn(
    @Body(new ZodValidationPipe(LoginRequestSchema)) body: LoginRequest,
  ): Promise<TokenPair> {
    return this.login.logIn(body);
  }
}
