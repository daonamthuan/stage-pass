import { Body, Controller, Post } from '@nestjs/common';

import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import type { UserAccount } from '../users/user-account.js';
import { type RegisterRequest, RegisterRequestSchema } from './auth.schemas.js';
import { RegistrationService } from './registration.service.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly registration: RegistrationService) {}

  @Post('register')
  async register(
    @Body(new ZodValidationPipe(RegisterRequestSchema)) body: RegisterRequest,
  ): Promise<UserAccount> {
    return this.registration.register(body);
  }
}
