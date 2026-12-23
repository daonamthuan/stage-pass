import { Injectable } from '@nestjs/common';
import type { components } from '@stagepass/contracts';

import { PrismaService } from '../database/prisma.service.js';

type DependencyCheck = components['schemas']['DependencyCheck'];

/** Reports a dead database within 5 s (feature 001, SC-005). */
export const READINESS_TIMEOUT_MS = 3000;

@Injectable()
export class DatabaseHealthIndicator {
  constructor(private readonly prisma: PrismaService) {}

  /** Never returns driver text. */
  async check(): Promise<DependencyCheck> {
    let timer: NodeJS.Timeout | undefined;
    const timedOut = new Promise<'timeout'>((resolve) => {
      timer = setTimeout(() => {
        resolve('timeout');
      }, READINESS_TIMEOUT_MS);
    });
    try {
      const probe = this.prisma.$queryRaw`SELECT 1`.then(() => 'up' as const);
      const outcome = await Promise.race([probe, timedOut]);
      return outcome === 'up' ? { status: 'up' } : { status: 'down', error: 'timeout' };
    } catch {
      return { status: 'down', error: 'unreachable' };
    } finally {
      clearTimeout(timer);
    }
  }
}
