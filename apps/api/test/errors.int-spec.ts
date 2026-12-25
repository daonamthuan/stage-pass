import type { Server } from 'node:http';

import { Body, Controller, Delete, Get, type INestApplication, Post, Res } from '@nestjs/common';
import type { Response as ServerResponse } from 'express';
import request, { type Response } from 'supertest';
import { z } from 'zod';

import { Public } from '../src/common/access/public.decorator.js';
import { ZodValidationPipe } from '../src/common/validation/zod-validation.pipe.js';
import { CORRELATION_HEADER } from '../src/logging/correlation-id.js';
import { startApp } from './support/app.js';
import type { LogCapture } from './support/log-capture.js';
import { expectProblem } from './support/problem.js';

const SECRET = 'hunter2';
const BODY_LIMIT_BYTES = 102_400;
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PINO_ERROR = 50;

const itemSchema = z
  .object({
    name: z.string(),
    password: z.string().min(12).regex(/[A-Z]/),
    price: z.number(),
    address: z.object({ city: z.string() }).strict(),
  })
  .strict();
const VALID_ITEM = {
  name: 'chair',
  password: 'Long-Enough-Password',
  price: 1,
  address: { city: 'Hue' },
};

let createdItems = 0;

@Controller('test')
class TestController {
  @Public()
  @Post('items')
  createItem(@Body(new ZodValidationPipe(itemSchema)) item: z.infer<typeof itemSchema>): unknown {
    createdItems += 1;
    return item;
  }

  @Public()
  @Delete('items')
  deleteItem(@Body(new ZodValidationPipe(itemSchema)) item: z.infer<typeof itemSchema>): unknown {
    return item;
  }

  @Public()
  @Post('anything')
  acceptAnything(): object {
    return {};
  }

  @Public()
  @Get('failure')
  fail(): never {
    throw new Error(`the password is ${SECRET}`);
  }

  @Public()
  @Get('failure-halfway')
  async failHalfway(@Res() response: ServerResponse): Promise<never> {
    await new Promise((resolve) => response.write('[1, 2', resolve));
    throw new Error('no more rows');
  }
}

interface Refusal {
  problem: string;
  status: number;
  code: string;
  method?: 'get' | 'post' | 'delete';
  path?: string;
  headers?: Record<string, string>;
  body?: string;
}

const UNKNOWN_ADDRESSES: Refusal[] = [
  { problem: 'an unknown address', status: 404, code: 'NOT_FOUND', method: 'get' },
  {
    problem: 'a method the address does not support',
    status: 404,
    code: 'NOT_FOUND',
    method: 'delete',
    path: '/health/live',
  },
];

const INVALID_JSON: Refusal[] = [
  { problem: 'broken JSON', body: `{"password":"${SECRET}` },
  { problem: 'broken JSON to the root', path: '/', body: `{"password":"${SECRET}` },
  { problem: 'broken JSON to an operation', path: '/test/items', body: `{"a": ${SECRET}}` },
  { problem: 'a bare value', path: '/test/items', body: `"${SECRET}"` },
].map((refusal) => ({ ...refusal, status: 400, code: 'VALIDATION_FAILED' }));

const UNREADABLE_BODIES: Refusal[] = [
  {
    problem: 'a body one byte over the limit',
    status: 413,
    code: 'PAYLOAD_TOO_LARGE',
    body: jsonOfSize(BODY_LIMIT_BYTES + 1),
  },
  {
    problem: 'an unsupported character set',
    status: 415,
    code: 'REQUEST_REJECTED',
    headers: { 'Content-Type': 'application/json; charset=koi8-r' },
    body: '{}',
  },
  {
    problem: 'an unsupported compression',
    status: 415,
    code: 'REQUEST_REJECTED',
    headers: { 'Content-Encoding': 'compress' },
    body: '{}',
  },
  {
    problem: 'a compressed body that cannot be unpacked',
    status: 400,
    code: 'REQUEST_REJECTED',
    headers: { 'Content-Encoding': 'gzip' },
    body: 'not gzip',
  },
];

function jsonOfSize(bytes: number): string {
  const empty = JSON.stringify({ text: '' });
  return JSON.stringify({ text: 'x'.repeat(bytes - empty.length) });
}

describe('one format for every error (US-06)', () => {
  let app: INestApplication<Server>;
  let logs: LogCapture;

  async function send(refusal: Refusal, headers: Record<string, string> = {}): Promise<Response> {
    const { method = 'post', path = '/nowhere', body } = refusal;
    const sent = request(app.getHttpServer())[method](path);
    if (body !== undefined) {
      sent.set('Content-Type', 'application/json');
    }
    return sent.set({ ...refusal.headers, ...headers }).send(body);
  }

  beforeAll(async () => {
    ({ app, logs } = await startApp({ controllers: [TestController] }));
  });

  afterAll(async () => {
    await app.close();
  });

  it.each(UNKNOWN_ADDRESSES)('AC-06.1: answers $problem with 404 NOT_FOUND', async (refusal) => {
    expectProblem(await send(refusal), refusal);
  });

  it('AC-06.1: answers HEAD to an unknown address with the headers of the error only', async () => {
    const response = await request(app.getHttpServer()).head('/nowhere');

    expect(response.status).toBe(404);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.headers[CORRELATION_HEADER]).toMatch(UUID_V4);
    expect(response.text).toBeUndefined();
  });

  it.each(INVALID_JSON)(
    'AC-06.2: answers $problem with one error for the whole body, repeating nothing of it',
    async (refusal) => {
      const response = await send(refusal);

      const { errors } = expectProblem(response, refusal);
      expect(errors?.map(({ field }) => field)).toEqual(['']);
      expect(response.text).not.toContain(SECRET);
    },
  );

  it('AC-06.3: accepts a body of exactly 100 KB', async () => {
    const response = await request(app.getHttpServer())
      .post('/test/anything')
      .set('Content-Type', 'application/json')
      .send(jsonOfSize(BODY_LIMIT_BYTES));

    expect(response.status).toBe(201);
  });

  it.each(UNREADABLE_BODIES)('AC-06.3: answers $problem with $status $code', async (refusal) => {
    expectProblem(await send(refusal), refusal);
  });

  it('AC-06.3: answers a broken percent code with 400 REQUEST_REJECTED and a correlation ID', async () => {
    const response = await request(app.getHttpServer())
      .get('/%FF')
      .set(CORRELATION_HEADER, 'percent-1');

    const { correlationId } = expectProblem(response, { status: 400, code: 'REQUEST_REJECTED' });
    expect(correlationId).toBe('percent-1');
  });

  it('AC-06.4: names every invalid field once by its path, and the operation does nothing', async () => {
    const before = createdItems;

    const response = await request(app.getHttpServer())
      .post('/test/items')
      .send({ ...VALID_ITEM, password: SECRET, price: 'x9', role: 'root', address: { city: 77 } });

    const { errors } = expectProblem(response, { status: 400, code: 'VALIDATION_FAILED' });
    expect(errors?.map(({ field }) => field).sort()).toEqual([
      'address.city',
      'password',
      'price',
      'role',
    ]);
    for (const { message } of errors ?? []) {
      expect(message).not.toMatch(/hunter2|x9|root|77/);
    }
    expect(createdItems).toBe(before);
  });

  it('AC-06.4: counts a form as no body, and accepts the same operation with JSON', async () => {
    const before = createdItems;

    const form = await request(app.getHttpServer())
      .post('/test/items')
      .type('form')
      .send({ name: 'chair' });
    const { errors } = expectProblem(form, { status: 400, code: 'VALIDATION_FAILED' });
    expect(errors?.map(({ field }) => field)).toEqual(['']);
    expect(createdItems).toBe(before);

    const json = await request(app.getHttpServer()).post('/test/items').send(VALID_ITEM);
    expect(json.status).toBe(201);
    expect(createdItems).toBe(before + 1);
  });

  // Node sends `Content-Length: 0` with an empty POST, and no length at all with an empty DELETE.
  it.each(['post', 'delete'] as const)(
    'AC-06.4: counts an empty JSON body as an object without fields (%s)',
    async (method) => {
      const response = await request(app.getHttpServer())
        [method]('/test/items')
        .set('Content-Type', 'application/json');

      const { errors } = expectProblem(response, { status: 400, code: 'VALIDATION_FAILED' });
      expect(errors?.map(({ field }) => field).sort()).toEqual([
        'address',
        'name',
        'password',
        'price',
      ]);
    },
  );

  it('AC-06.5: hides the cause of an unexpected failure and logs it once with its stack', async () => {
    const response = await request(app.getHttpServer())
      .get('/test/failure')
      .set(CORRELATION_HEADER, 'failure-1');

    expectProblem(response, { status: 500, code: 'INTERNAL_ERROR' });
    expect(response.text).not.toContain(SECRET);

    expect(await logs.requestLinesFor('failure-1')).toHaveLength(1);
    const causes = logs
      .linesFor('failure-1')
      .filter((line) => JSON.stringify(line).includes(SECRET));
    expect(causes).toEqual([
      expect.objectContaining({
        level: PINO_ERROR,
        err: expect.objectContaining({
          type: 'Error',
          stack: expect.stringContaining('errors.int-spec') as string,
        }) as object,
      }),
    ]);
  });

  it('AC-06.5: breaks off an answer that fails halfway, so the client cannot take it as whole', async () => {
    const answer = request(app.getHttpServer())
      .get('/test/failure-halfway')
      .set(CORRELATION_HEADER, 'halfway-1');

    await expect(answer).rejects.toThrow('aborted');
    expect(await logs.requestLinesFor('halfway-1')).toHaveLength(1);
    expect(JSON.stringify(logs.linesFor('halfway-1'))).toContain('no more rows');
  });

  it.each([...UNKNOWN_ADDRESSES, ...INVALID_JSON, ...UNREADABLE_BODIES])(
    'AC-06.7: $problem keeps the correlation ID of the caller, or gets one, on one request line',
    async (refusal) => {
      const sent = `refused-${refusal.problem}`;

      const withId = await send(refusal, { [CORRELATION_HEADER]: sent });
      const withoutId = await send(refusal);

      expect(expectProblem(withId, refusal).correlationId).toBe(sent);
      expect(await logs.requestLinesFor(sent)).toHaveLength(1);
      const generated = expectProblem(withoutId, refusal).correlationId;
      expect(generated).toMatch(UUID_V4);
      expect(await logs.requestLinesFor(generated)).toHaveLength(1);
    },
  );
});
