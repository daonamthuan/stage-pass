import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

/** A paused database keeps its connections open but answers nothing. */
export async function pauseContainer(containerId: string): Promise<void> {
  await execFileAsync('docker', ['pause', containerId]);
}

export async function unpauseContainer(containerId: string): Promise<void> {
  await execFileAsync('docker', ['unpause', containerId]);
}
