import { Injectable } from '@nestjs/common';
import type { components } from '@stagepass/contracts';

import { PrismaService } from '../database/prisma.service.js';

type DependencyCheck = components['schemas']['DependencyCheck'];

/** The readiness probe gives up after 3 s, so a dead database is reported within SC-005's 5 s. */
export const READINESS_TIMEOUT_MS = 3000;

/** Probes the database for readiness (AC-01.6, AC-01.7). */
@Injectable()
export class DatabaseHealthIndicator {
  constructor(private readonly prisma: PrismaService) {}

  /** Tagged `SELECT 1` (SEC-DB-001) raced against the timeout. Never returns driver text. */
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
