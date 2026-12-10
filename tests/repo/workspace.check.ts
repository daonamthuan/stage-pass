import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { REPO_ROOT, run } from './support/run.js';

// User Story 1: a working workspace from a fresh clone (spec AC-01.1 to AC-01.4).

const WORKSPACE_FOLDERS = ['apps', 'packages', 'tests'];

interface WorkspacePackage {
  name: string;
  scripts: Record<string, string>;
}

function readWorkspacePackages(): WorkspacePackage[] {
  return WORKSPACE_FOLDERS.flatMap((folder) =>
    readdirSync(path.join(REPO_ROOT, folder), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => path.join(REPO_ROOT, folder, entry.name, 'package.json'))
      .filter((file) => existsSync(file))
      .map((file) => {
        const json = JSON.parse(readFileSync(file, 'utf8')) as Partial<WorkspacePackage>;
        return { name: json.name ?? file, scripts: json.scripts ?? {} };
      }),
  );
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

describe('workspace (US-01)', () => {
  it('AC-01.1: install with the frozen lockfile succeeds and leaves the lockfile unchanged', async () => {
    const install = await run('pnpm install --frozen-lockfile');
    expect(install.exitCode).toBe(0);

    const status = await run('git status --porcelain pnpm-lock.yaml');
    expect(status.exitCode).toBe(0);
    expect(status.stdout.trim()).toBe('');
  });

  it('AC-01.2: the root build builds the contracts package, the API and the web app', async () => {
    const build = await run('pnpm exec turbo run build');
    expect(build.exitCode).toBe(0);

    for (const output of [
      'packages/contracts/dist/index.js',
      'apps/api/dist/main.js',
      'apps/web/.next/BUILD_ID',
    ]) {
      expect(existsSync(path.join(REPO_ROOT, output))).toBe(true);
    }
  });

  it('AC-01.3: the root test runs every package that has tests and labels each result with its package', async () => {
    const withTests = readWorkspacePackages()
      .filter((pkg) => pkg.scripts.test !== undefined)
      .map((pkg) => pkg.name);
    expect(withTests).toContain('@stagepass/api');
    // Repository checks run Turbo themselves, so they must never run inside `turbo run test` (research R8).
    expect(withTests).not.toContain('@stagepass/repo-checks');

    const test = await run('pnpm exec turbo run test --no-color');
    expect(test.exitCode).toBe(0);
    for (const name of withTests) {
      expect(test.stdout).toMatch(new RegExp(`^${escapeRegExp(name)}:test: `, 'm'));
    }
    expect(test.stdout).not.toMatch(/^@stagepass\/repo-checks:/m);
  });

  it('AC-01.4: an unchanged rebuild reuses every cached result', async () => {
    const command = 'pnpm exec turbo run build --filter=@stagepass/contracts --no-color';
    const first = await run(`${command} --force`);
    expect(first.exitCode).toBe(0);

    const second = await run(command);
    expect(second.exitCode).toBe(0);
    expect(second.stdout).toContain('FULL TURBO');

    // SC-003's speed-up ratio is measured in T044, not asserted here, to avoid timing flakiness.
    process.stdout.write(
      `AC-01.4 durations: forced ${String(first.durationMs)} ms, cached ${String(second.durationMs)} ms\n`,
    );
  });
});
