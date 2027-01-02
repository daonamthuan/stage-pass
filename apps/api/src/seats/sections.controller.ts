import { Body, Controller, Param, Post } from '@nestjs/common';

import type { AuthenticatedUser } from '../common/access/authenticated-user.js';
import { CurrentUser } from '../common/access/current-user.decorator.js';
import { Roles } from '../common/access/roles.decorator.js';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import { Role } from '../generated/prisma/client.js';
import type { OrganizerSection } from './organizer-section.js';
import { type EventParams, EventParamsSchema } from './seats.schemas.js';
import { type CreateSectionRequest, CreateSectionRequestSchema } from './sections.schemas.js';
import { SectionsService } from './sections.service.js';

@Controller('events/:eventId/sections')
export class SectionsController {
  constructor(private readonly sectionsService: SectionsService) {}

  @Roles(Role.organizer)
  @Post()
  async add(
    @CurrentUser() { userId }: AuthenticatedUser,
    @Param(new ZodValidationPipe(EventParamsSchema)) { eventId }: EventParams,
    @Body(new ZodValidationPipe(CreateSectionRequestSchema)) section: CreateSectionRequest,
  ): Promise<OrganizerSection> {
    return this.sectionsService.add(userId, eventId, section);
  }
}
