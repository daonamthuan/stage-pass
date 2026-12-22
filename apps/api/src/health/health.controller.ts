import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import type { components } from '@stagepass/contracts';
import type { Response } from 'express';

import { Public } from '../auth/access/public.decorator.js';
import { DatabaseHealthIndicator } from './database-health.indicator.js';

type LivenessResponse = components['schemas']['LivenessResponse'];
type ReadinessResponse = components['schemas']['ReadinessResponse'];

/** Has no dependencies, so it can never touch the database (AC-01.23). */
@Public()
@Controller('health')
export class LivenessController {
  @Get('live')
  live(): LivenessResponse {
    return { status: 'up' };
  }
}

/** Sets the 503 itself: throwing would turn the body into problem details (ADR 0005). */
@Public()
@Controller('health')
export class ReadinessController {
  constructor(private readonly database: DatabaseHealthIndicator) {}

  @Get('ready')
  async ready(@Res({ passthrough: true }) response: Response): Promise<ReadinessResponse> {
    const database = await this.database.check();
    if (database.status === 'up') {
      return { status: 'ready', checks: { database } };
    }
    response.status(HttpStatus.SERVICE_UNAVAILABLE);
    return { status: 'not_ready', checks: { database } };
  }
}
