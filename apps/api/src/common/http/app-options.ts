import type { NestApplicationOptions } from '@nestjs/common';

// Nest's own body parser would run before the logger; BodyParsingModule replaces it.
export const APP_OPTIONS: NestApplicationOptions = { bodyParser: false };
