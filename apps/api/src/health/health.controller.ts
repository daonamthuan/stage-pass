import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import type { components } from '@stagepass/contracts';
import type { Response } from 'express';

import { Public } from '../common/access/public.decorator.js';
import { DatabaseHealthIndicator } from './database-health.indicator.js';

type LivenessResponse = components['schemas']['LivenessResponse'];
type ReadinessResponse = components['schemas']['ReadinessResponse'];

@Controller('health')
export class LivenessController {
  @Public()
  @Get('live')
  live(): LivenessResponse {
    return { status: 'up' };
  }
}

@Controller('health')
export class ReadinessController {
  constructor(private readonly databaseHealthIndicator: DatabaseHealthIndicator) {}

  @Public()
  @Get('ready')
  async ready(@Res({ passthrough: true }) response: Response): Promise<ReadinessResponse> {
    const database = await this.databaseHealthIndicator.check();
    if (database.status === 'up') {
      return { status: 'ready', checks: { database } };
    }
    response.status(HttpStatus.SERVICE_UNAVAILABLE);
    return { status: 'not_ready', checks: { database } };
  }
}
