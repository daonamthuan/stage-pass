import { Controller, Get, HttpException, HttpStatus } from '@nestjs/common';
import type { components } from '@stagepass/contracts';

import { DatabaseHealthIndicator } from './database-health.indicator.js';

// Response shapes come from the contract (FR-012, data-model.md).
type LivenessResponse = components['schemas']['LivenessResponse'];
type ReadinessResponse = components['schemas']['ReadinessResponse'];

/**
 * Liveness: the process is up. Deliberately has no dependencies, so it can never touch the
 * database (AC-01.23).
 */
@Controller('health')
export class LivenessController {
  @Get('live')
  live(): LivenessResponse {
    return { status: 'up' };
  }
}

/**
 * Readiness: the API can serve traffic, which needs the database (AC-01.6, AC-01.7). The
 * controller only maps the dependency checks to 200 or 503; each probe lives in its indicator.
 */
@Controller('health')
export class ReadinessController {
  constructor(private readonly database: DatabaseHealthIndicator) {}

  @Get('ready')
  async ready(): Promise<ReadinessResponse> {
    const database = await this.database.check();
    if (database.status === 'up') {
      return { status: 'ready', checks: { database } };
    }
    const body: ReadinessResponse = { status: 'not_ready', checks: { database } };
    throw new HttpException(body, HttpStatus.SERVICE_UNAVAILABLE);
  }
}
