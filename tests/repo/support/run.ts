import { spawn } from 'node:child_process';
import path from 'node:path';

export const REPO_ROOT = path.resolve(import.meta.dirname, '../../..');

export interface RunResult {
  command: string;
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
}

export interface RunOptions {
  cwd?: string;
  env?: Record<string, string>;
}

export function outputOf({ stdout, stderr }: RunResult): string {
  return `${stdout}\n${stderr}`;
}

/** Throws instead of comparing exit codes, because Jest would leave the output out of its diff. */
export function expectSuccess(result: RunResult): void {
  if (result.exitCode !== 0) {
    throw new Error(
      `\`${result.command}\` failed with exit code ${String(result.exitCode)}:\n${outputOf(result)}`,
    );
  }
}

/** Never rejects on a non-zero exit code: checks assert on it themselves. */
export async function run(command: string, options: RunOptions = {}): Promise<RunResult> {
  const startedAt = performance.now();
  const child = spawn(command, {
    cwd: path.resolve(REPO_ROOT, options.cwd ?? '.'),
    env: { ...process.env, ...options.env },
    shell: true,
  });
  const stdout: Buffer[] = [];
  const stderr: Buffer[] = [];
  child.stdout.on('data', (chunk: Buffer) => stdout.push(chunk));
  child.stderr.on('data', (chunk: Buffer) => stderr.push(chunk));

  return new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('close', (code, signal) => {
      resolve({
        command,
        // A process killed by a signal has no exit code.
        exitCode: code ?? (signal === null ? 0 : 1),
        stdout: Buffer.concat(stdout).toString('utf8'),
        stderr: Buffer.concat(stderr).toString('utf8'),
        durationMs: Math.round(performance.now() - startedAt),
      });
    });
  });
}
