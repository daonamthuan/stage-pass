import { Module } from '@nestjs/common';

import { DatabaseModule } from '../database/database.module.js';
import { DatabaseHealthIndicator } from './database-health.indicator.js';
import { LivenessController, ReadinessController } from './health.controller.js';

@Module({
  imports: [DatabaseModule],
  controllers: [LivenessController, ReadinessController],
  providers: [DatabaseHealthIndicator],
})
export class HealthModule {}
