import { readFileSync } from 'node:fs';
import path from 'node:path';

import { REPO_ROOT } from './run.js';

/**
 * Reads the KEY=value lines of an env file in the repository, ignoring comments and blank
 * lines. Values are taken as written: no quotes are stripped and no `export` prefix is allowed.
 */
export function readEnvFile(file: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const line of readFileSync(path.join(REPO_ROOT, file), 'utf8').split(/\r?\n/)) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (match?.[1] !== undefined && match[2] !== undefined) {
      values[match[1]] = match[2];
    }
  }
  return values;
}
