import { Body, Controller, Post } from '@nestjs/common';

import type { AuthenticatedUser } from '../common/access/authenticated-user.js';
import { CurrentUser } from '../common/access/current-user.decorator.js';
import { Roles } from '../common/access/roles.decorator.js';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import { Role } from '../generated/prisma/client.js';
import type { CustomerOrder } from './customer-order.js';
import { type CreateOrderRequest, CreateOrderRequestSchema } from './orders.schemas.js';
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
}
