import { Writable } from 'node:stream';
import { setTimeout as sleep } from 'node:timers/promises';

import type { Response } from 'supertest';

export type LogLine = Record<string, unknown>;

const LOG_WAIT_MS = 1000;
const LOG_POLL_MS = 20;
const PINO_FIELDS = new Set(['level', 'time', 'pid', 'hostname', 'msg', 'correlationId']);

export class LogCapture {
  private text = '';

  readonly stream = new Writable({
    write: (chunk: Buffer, _encoding, callback): void => {
      this.text += chunk.toString('utf8');
      callback();
    },
  });

  /** A line that isn't JSON fails the test (structured logs). */
  lines(): LogLine[] {
    return this.text
      .split('\n')
      .filter((line) => line !== '')
      .map((line) => JSON.parse(line) as LogLine);
  }

  linesFor(correlationId: string): LogLine[] {
    return this.lines().filter((line) => line.correlationId === correlationId);
  }

  securityEventsOf(response: Response): LogLine[] {
    return this.linesFor(String(response.headers['x-correlation-id']))
      .filter((line) => 'event' in line)
      .map((line) =>
        Object.fromEntries(Object.entries(line).filter(([field]) => !PINO_FIELDS.has(field))),
      );
  }

  /** The line is written when the response finishes, which can trail the client, so this waits. */
  async requestLinesFor(correlationId: string): Promise<LogLine[]> {
    const deadline = performance.now() + LOG_WAIT_MS;
    let matches: LogLine[] = [];
    while (matches.length === 0 && performance.now() < deadline) {
      await sleep(LOG_POLL_MS);
      matches = this.linesFor(correlationId).filter((line) => 'responseTime' in line);
    }
    return matches;
  }

  rawText(): string {
    return this.text;
  }
}
