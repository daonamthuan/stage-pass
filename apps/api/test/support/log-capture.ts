import { Writable } from 'node:stream';
import { setTimeout as sleep } from 'node:timers/promises';

export type LogLine = Record<string, unknown>;

const LOG_WAIT_MS = 1000;
const LOG_POLL_MS = 20;

export class LogCapture {
  private text = '';

  readonly stream = new Writable({
    write: (chunk: Buffer, _encoding, callback): void => {
      this.text += chunk.toString('utf8');
      callback();
    },
  });

  lines(): LogLine[] {
    return this.text
      .split('\n')
      .filter((line) => line !== '')
      .map((line) => JSON.parse(line) as LogLine);
  }

  linesFor(correlationId: string): LogLine[] {
    return this.lines().filter((line) => line.correlationId === correlationId);
  }

  eventLines(event: string): LogLine[] {
    return this.lines().filter((line) => line.event === event);
  }

  /** The line is written when the response finishes, which can trail the client, so this waits. */
  async completionLinesFor(correlationId: string): Promise<LogLine[]> {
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
