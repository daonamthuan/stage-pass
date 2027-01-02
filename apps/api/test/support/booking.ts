import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';

import type { INestApplication } from '@nestjs/common';
import type { components } from '@stagepass/contracts';
import request, { type Response } from 'supertest';

import { AccessTokenService } from '../../src/auth/tokens/access-token.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import type { Order, OrderSeat, Role } from '../../src/generated/prisma/client.js';
import { TEST_USER_ID } from './database.js';

export interface Caller {
  userId: string;
  accessToken: string;
}

export async function createCaller(
  app: INestApplication<Server>,
  role: Role = 'customer',
): Promise<Caller> {
  const { id: userId } = await app.get(PrismaService, { strict: false }).user.create({
    data: {
      email: `${randomUUID()}@example.com`,
      password: 'nobody-logs-in',
      role,
      createdBy: TEST_USER_ID,
      updatedBy: TEST_USER_ID,
    },
  });
  return callerWithRole(app, userId, role);
}

export async function callerWithRole(
  app: INestApplication<Server>,
  userId: string,
  role: Role,
): Promise<Caller> {
  const { token } = await app
    .get(AccessTokenService, { strict: false })
    .sign({ userId, role, sessionId: randomUUID() });
  return { userId, accessToken: token };
}

type OrderInput = Pick<Order, 'customerId' | 'eventId'> &
  Partial<Pick<Order, 'id' | 'status' | 'createdAt'>> & {
    seats: Pick<OrderSeat, 'seatId' | 'price'>[];
  };

export async function createOrder(
  prisma: PrismaService,
  { seats, status = 'held', ...order }: OrderInput,
): Promise<Order> {
  const users = { createdBy: TEST_USER_ID, updatedBy: TEST_USER_ID };
  const releasedAt = status === 'cancelled' ? new Date() : null;
  return prisma.order.create({
    data: {
      ...order,
      ...users,
      status,
      seats: { create: seats.map((seat) => ({ ...seat, ...users, releasedAt })) },
    },
  });
}

export async function sendOrder(
  app: INestApplication<Server>,
  body: object,
  accessToken?: string,
): Promise<Response> {
  const call = request(app.getHttpServer()).post('/orders').send(body);
  return accessToken === undefined ? call : call.auth(accessToken, { type: 'bearer' });
}

export async function seatMapStatuses(
  app: INestApplication<Server>,
  eventId: string,
): Promise<(string | undefined)[]> {
  const response = await request(app.getHttpServer()).get(`/events/${eventId}/seats`).expect(200);
  const { sections } = response.body as components['schemas']['SeatMap'];
  return sections.flatMap(({ seats = [] }) => seats.map(({ status }) => status));
}

export async function storedOrders(
  prisma: PrismaService,
  eventId: string,
): Promise<(Order & { seats: OrderSeat[] })[]> {
  return prisma.order.findMany({ where: { eventId }, include: { seats: true } });
}

export async function expectNothingHeld(prisma: PrismaService, eventId: string): Promise<void> {
  await expect(storedOrders(prisma, eventId)).resolves.toEqual([]);
  await expect(
    prisma.seat.count({ where: { section: { eventId }, status: 'held' } }),
  ).resolves.toBe(0);
}
