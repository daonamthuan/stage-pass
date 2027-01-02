import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';

import type { AuthenticatedUser } from '../common/access/authenticated-user.js';
import { CurrentUser } from '../common/access/current-user.decorator.js';
import { Roles } from '../common/access/roles.decorator.js';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import { Role } from '../generated/prisma/client.js';
import type { CustomerOrder, OrderPage } from './customer-order.js';
import {
  type CreateOrderRequest,
  CreateOrderRequestSchema,
  type ListOrdersQuery,
  ListOrdersQuerySchema,
  type OrderParams,
  OrderParamsSchema,
} from './orders.schemas.js';
import { OrdersService } from './orders.service.js';

@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Roles(Role.customer)
  @Post()
  async create(
    @CurrentUser() { userId }: AuthenticatedUser,
    @Body(new ZodValidationPipe(CreateOrderRequestSchema)) selection: CreateOrderRequest,
  ): Promise<CustomerOrder> {
    return this.ordersService.hold(userId, selection);
  }

  // Both without @Roles() on purpose: a customer who becomes an organizer keeps their orders.
  @Get()
  async list(
    @CurrentUser() { userId }: AuthenticatedUser,
    @Query(new ZodValidationPipe(ListOrdersQuerySchema)) query: ListOrdersQuery,
  ): Promise<OrderPage> {
    return this.ordersService.listOwn(userId, query);
  }

  @Get(':orderId')
  async getOne(
    @CurrentUser() { userId }: AuthenticatedUser,
    @Param(new ZodValidationPipe(OrderParamsSchema)) { orderId }: OrderParams,
  ): Promise<CustomerOrder> {
    return this.ordersService.getOwn(userId, orderId);
  }
}
