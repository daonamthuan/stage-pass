import type { Server } from 'node:http';

import { Controller, Get, type INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { CLOCK } from '../../common/clock.js';
import { AccessTokenService } from '../tokens/access-token.service.js';
import { AccessTokenGuard } from './access-token.guard.js';
import type { AuthenticatedUser } from './authenticated-user.js';
import { CurrentUser } from './current-user.decorator.js';
import { Public } from './public.decorator.js';

const USER: AuthenticatedUser = {
  userId: '6f1f0c5e-0b1c-4c55-9b6e-2f3d1f0a7c11',
  role: 'customer',
  sessionId: '0d9a3a52-7a41-4f0b-8a55-0a4f3f1f9d22',
};

@Controller()
class MixedController {
  @Get('protected')
  whoAmI(@CurrentUser() user: AuthenticatedUser): AuthenticatedUser {
    return user;
  }

  @Public()
  @Get('public-handler')
  open(): string {
    return 'open';
  }
}

@Public()
@Controller('public-controller')
class PublicController {
  @Get()
  open(): string {
    return 'open';
  }
}

describe('AccessTokenGuard (FR-010)', () => {
  let app: INestApplication<Server>;
  let token: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [JwtModule.register({ secret: 'unit-tests-only-jwt-access-secret-value' })],
      controllers: [MixedController, PublicController],
      providers: [
        AccessTokenService,
        { provide: CLOCK, useValue: (): Date => new Date() },
        { provide: APP_GUARD, useClass: AccessTokenGuard },
      ],
    }).compile();
    app = moduleRef.createNestApplication<INestApplication<Server>>();
    await app.init();
    ({ token } = await app.get(AccessTokenService).sign(USER));
  });

  afterAll(async () => {
    await app.close();
  });

  it.each(['/public-handler', '/public-controller'])('%s needs no token', async (path) => {
    const response = await request(app.getHttpServer()).get(path);

    expect(response.status).toBe(200);
  });

  it.each(['Bearer', 'bearer'])('attaches the identity of a valid "%s" token', async (scheme) => {
    const response = await request(app.getHttpServer())
      .get('/protected')
      .set('Authorization', `${scheme} ${token}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual(USER);
  });

  it('AC-02.9: refuses a request without a token', async () => {
    const response = await request(app.getHttpServer()).get('/protected');

    expect(response.status).toBe(401);
    expect(response.body).toMatchObject({ code: 'UNAUTHORIZED' });
  });

  it.each([
    ['an invalid token', (): string => 'Bearer abc'],
    ['no token after the scheme', (): string => 'Bearer '],
    ['another scheme', (): string => `Basic ${token}`],
    ['a bare token', (): string => token],
    ['text after the token', (): string => `Bearer ${token} extra`],
  ])('AC-02.9: refuses %s', async (_case, header) => {
    const response = await request(app.getHttpServer())
      .get('/protected')
      .set('Authorization', header());

    expect(response.status).toBe(401);
    expect(response.body).toMatchObject({ code: 'UNAUTHORIZED' });
  });
});
