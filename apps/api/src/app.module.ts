import { Module } from '@nestjs/common';

import { ConfigModule } from './config/config.module.js';
import { LoggingModule } from './logging/logging.module.js';

// Database and health modules are added by T026–T028.
@Module({ imports: [ConfigModule, LoggingModule] })
export class AppModule {}
