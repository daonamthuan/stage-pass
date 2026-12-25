import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import type { components } from '@stagepass/contracts';
import type { Response } from 'express';

import { Public } from '../common/access/public.decorator.js';
import { DatabaseHealthIndicator } from './database-health.indicator.js';

type LivenessResponse = components['schemas']['LivenessResponse'];
type ReadinessResponse = components['schemas']['ReadinessResponse'];

/**
 * Liveness: the process is up. Deliberately has no dependencies, so it can never touch the
 * database (AC-01.23).
 */
@Controller('health')
export class LivenessController {
  @Public()
  @Get('live')
  live(): LivenessResponse {
    return { status: 'up' };
  }
}

/**
 * Readiness: the API can serve traffic, which needs the database (AC-01.6, AC-01.7). The
 * controller only maps the dependency checks to 200 or 503; each probe lives in its indicator.
 * It sets the 503 itself: thrown, it would get the error format instead of its own body.
 */
@Controller('health')
export class ReadinessController {
  constructor(private readonly database: DatabaseHealthIndicator) {}

  @Public()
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
