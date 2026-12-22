import { spawn } from 'node:child_process';
import path from 'node:path';

export const REPO_ROOT = path.resolve(import.meta.dirname, '../../..');

export interface RunResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
}

export interface RunOptions {
  cwd?: string;
  env?: Record<string, string>;
}

/** Never rejects on a non-zero exit code: checks assert on `exitCode` themselves. */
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
        // A process killed by a signal has no exit code.
        exitCode: code ?? (signal === null ? 0 : 1),
        stdout: Buffer.concat(stdout).toString('utf8'),
        stderr: Buffer.concat(stderr).toString('utf8'),
        durationMs: Math.round(performance.now() - startedAt),
      });
    });
  });
}
