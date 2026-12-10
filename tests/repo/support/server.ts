import { type ChildProcess, spawn } from 'node:child_process';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import { REPO_ROOT } from './run.js';

const POLL_INTERVAL_MS = 250;
const DEFAULT_READY_TIMEOUT_MS = 60_000;

export interface StartServerOptions {
  /** Node script to run, relative to `cwd` (no shell, so stopping it stops the server itself). */
  script: string;
  args?: string[];
  /** Working directory, relative to the repository root. */
  cwd: string;
  env?: Record<string, string>;
  /** URL polled until it answers with any HTTP status. */
  readyUrl: string;
  readyTimeoutMs?: number;
}

export interface RunningServer {
  /** Output so far, for failure messages. */
  output: () => string;
  stop: () => Promise<void>;
}

async function stopProcess(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) {
    return;
  }
  const exited = new Promise<void>((resolve) => {
    child.once('exit', () => {
      resolve();
    });
  });
  child.kill();
  await exited;
}

/** One probe of `url`, aborted when `timeoutMs` runs out so it cannot outlast the deadline. */
async function isAnswering(url: string, timeoutMs: number): Promise<boolean> {
  try {
    await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    return true;
  } catch {
    return false;
  }
}

/**
 * Starts a long-running Node server and resolves once `readyUrl` answers. Rejects, after
 * stopping the process, if it exits early or does not answer in time.
 */
export async function startServer(options: StartServerOptions): Promise<RunningServer> {
  const child = spawn(process.execPath, [options.script, ...(options.args ?? [])], {
    cwd: path.resolve(REPO_ROOT, options.cwd),
    env: { ...process.env, ...options.env },
  });
  let output = '';
  child.stdout.on('data', (chunk: Buffer) => (output += chunk.toString('utf8')));
  child.stderr.on('data', (chunk: Buffer) => (output += chunk.toString('utf8')));
  const server: RunningServer = { output: () => output, stop: async () => stopProcess(child) };

  const deadline = performance.now() + (options.readyTimeoutMs ?? DEFAULT_READY_TIMEOUT_MS);
  while (performance.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`Server exited with code ${String(child.exitCode)}:\n${output}`);
    }
    const remainingMs = Math.max(1, Math.ceil(deadline - performance.now()));
    // An answer that arrives after the deadline does not count.
    if ((await isAnswering(options.readyUrl, remainingMs)) && performance.now() < deadline) {
      return server;
    }
    await sleep(POLL_INTERVAL_MS);
  }
  await server.stop();
  throw new Error(`Server did not answer ${options.readyUrl} in time:\n${output}`);
}
