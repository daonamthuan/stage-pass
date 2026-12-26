import type { Server } from 'node:http';

import { Controller, Get, type INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request, { type Response } from 'supertest';

import type { Problem } from '../../src/common/errors/problem.js';
import { registerAndLogIn } from '../support/accounts.js';
import { startApp, TEST_JWT_ACCESS_SECRET } from '../support/app.js';
import { startDatabase, type TestDatabase } from '../support/database.js';
import type { LogCapture } from '../support/log-capture.js';
import { expectProblem } from '../support/problem.js';

const PASSWORD = 'correct-horse-1';
const UNAUTHORIZED = { status: 401, code: 'UNAUTHORIZED' };
const NO_JWT = 'no-jwt-at-all';

let runs = 0;

@Controller('test')
class NewOperationController {
  @Get('new-operation')
  run(): object {
    runs += 1;
    return {};
  }
}

function encode(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function withoutCorrelationId(problem: Problem): Omit<Problem, 'correlationId'> {
  const { status, title, code } = problem;
  return { status, title, code };
}

describe('access tokens (US-09)', () => {
  const jwt = new JwtService({ secret: TEST_JWT_ACCESS_SECRET });
  const sentTokens: string[] = [];
  const answers: string[] = [];
  let database: TestDatabase;
  let app: INestApplication<Server>;
  let logs: LogCapture;
  let validToken: string;
  let claims: Record<string, unknown>;

  beforeAll(async () => {
    database = await startDatabase();
    ({ app, logs } = await startApp({
      databaseUrl: database.url,
      controllers: [NewOperationController],
    }));
    ({ accessToken: validToken } = await registerAndLogIn(app, {
      email: 'ana@example.com',
      password: PASSWORD,
    }));
    claims = jwt.decode<Record<string, unknown>>(validToken);
  });

  beforeEach(() => {
    runs = 0;
  });

  afterAll(async () => {
    await app.close();
    await database.stop();
  });

  async function callNewOperation(
    token?: string,
    credentials = `Bearer ${String(token)}`,
  ): Promise<Response> {
    const call = request(app.getHttpServer()).get('/test/new-operation');
    if (token === undefined) {
      return call;
    }
    sentTokens.push(token);
    const response = await call.set('Authorization', credentials);
    answers.push(response.text);
    return response;
  }

  function withChangedSignature(): string {
    const [header = '', payload = '', signature = ''] = validToken.split('.');
    return `${header}.${payload}.${signature.startsWith('A') ? 'B' : 'A'}${signature.slice(1)}`;
  }

  function withRole(role: string): string {
    const [header = '', , signature = ''] = validToken.split('.');
    return `${header}.${encode({ ...claims, role })}.${signature}`;
  }

  it.each(['Bearer', 'bearer'])(
    'control: accepts a valid token after "%s", also one that the test signed itself',
    async (scheme) => {
      const fromLogin = await callNewOperation(validToken, `${scheme} ${validToken}`);
      const signedHere = jwt.sign(claims);
      const fromTest = await callNewOperation(signedHere, `${scheme} ${signedHere}`);

      expect([fromLogin.status, fromTest.status]).toEqual([200, 200]);
      expect(runs).toBe(2);
    },
  );

  it('AC-09.3, AC-09.6: a new operation refuses a call without a token', async () => {
    const response = await callNewOperation();

    expectProblem(response, UNAUTHORIZED);
    expect(response.headers['www-authenticate']).toBe('Bearer');
    expect(runs).toBe(0);
  });

  it.each([
    ['a text that is no token', (): string => NO_JWT],
    ['a changed signature', withChangedSignature],
    ['a changed role', (): string => withRole('admin')],
    [
      'another secret',
      (): string => jwt.sign(claims, { secret: 'another-secret-of-32-characters!' }),
    ],
    ['another algorithm', (): string => jwt.sign(claims, { algorithm: 'HS512' })],
    ['no algorithm', (): string => `${encode({ alg: 'none', typ: 'JWT' })}.${encode(claims)}.`],
    ['another issuer', (): string => jwt.sign({ ...claims, iss: 'someone-else' })],
    ['another audience', (): string => jwt.sign({ ...claims, aud: 'someone-else' })],
    ['an expiry in the past', (): string => jwt.sign({ ...claims, exp: Number(claims.iat) - 1 })],
  ])('AC-09.3: answers %s like a call without a token', async (_case, token) => {
    const withoutToken = await callNewOperation();

    const response = await callNewOperation(token());

    expect(withoutCorrelationId(expectProblem(response, UNAUTHORIZED))).toEqual(
      withoutCorrelationId(expectProblem(withoutToken, UNAUTHORIZED)),
    );
    expect(response.headers['www-authenticate']).toBe('Bearer');
    expect(runs).toBe(0);
  });

  it.each([
    ['another scheme', (): string => `Basic ${validToken}`],
    ['no scheme', (): string => validToken],
    ['no token after the scheme', (): string => 'Bearer '],
    ['text after the token', (): string => `Bearer ${validToken} more`],
  ])('AC-09.3: refuses a valid token with %s', async (_case, credentials) => {
    const response = await callNewOperation(validToken, credentials());

    expectProblem(response, UNAUTHORIZED);
    expect(runs).toBe(0);
  });

  it.each([
    ['without a token', 'binh@example.com', undefined],
    ['with a wrong token', 'chi@example.com', `Bearer ${NO_JWT}`],
  ])('AC-09.5: the public operations answer as before %s', async (_case, email, authorization) => {
    const server = app.getHttpServer();
    const headers: Record<string, string> = authorization === undefined ? {} : { authorization };
    const credentials = { email, password: PASSWORD };

    const live = await request(server).get('/health/live').set(headers);
    const ready = await request(server).get('/health/ready').set(headers);
    const register = await request(server).post('/auth/register').set(headers).send(credentials);
    const login = await request(server).post('/auth/login').set(headers).send(credentials);

    expect([live, ready, register, login].map(({ status }) => status)).toEqual([
      200, 200, 201, 200,
    ]);
    answers.push(live.text, ready.text, register.text);
  });

  // Keep this test last: it searches the log of all tests above it for secrets.
  it('AC-09.7: writes no token to the log or into an answer', () => {
    const output = [logs.rawText(), ...answers].join('\n');

    expect(output).toContain('/test/new-operation');
    expect(new Set(sentTokens).size).toBeGreaterThan(9);
    for (const token of sentTokens) {
      expect(output).not.toContain(token);
    }
  });
});
