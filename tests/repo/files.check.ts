import { readFileSync } from 'node:fs';
import path from 'node:path';

import { readEnvFile } from './support/env-file.js';
import { REPO_ROOT, run } from './support/run.js';

function readRepoFile(file: string): string {
  return readFileSync(path.join(REPO_ROOT, file), 'utf8');
}

const ERROR_SEVERITIES: unknown[] = [2, 'error'];

function severityOf(setting: unknown): unknown {
  return Array.isArray(setting) ? (setting as unknown[])[0] : setting;
}

/** Leaves out rules turned down to `warn` or `off`, so weakened enforcement fails the checks. */
async function eslintErrorRulesFor(file: string): Promise<string[]> {
  const result = await run(`pnpm exec eslint --print-config ${file}`);
  expect(result.exitCode).toBe(0);
  const config = JSON.parse(result.stdout) as { rules?: Record<string, unknown> };
  return Object.entries(config.rules ?? {})
    .filter(([, setting]) => ERROR_SEVERITIES.includes(severityOf(setting)))
    .map(([rule]) => rule);
}

const ROOT_RULES = ['@typescript-eslint/no-floating-promises', 'simple-import-sort/imports'];
const WEB_RULES = [
  '@next/next/no-html-link-for-pages',
  'react-hooks/rules-of-hooks',
  'react/no-danger',
];

describe('files and style (US-01)', () => {
  it('AC-01.18: text files are stored with LF line endings', async () => {
    expect(readRepoFile('.gitattributes')).toMatch(/^\* text=auto eol=lf$/m);

    const result = await run('git ls-files --eol');
    expect(result.exitCode).toBe(0);
    // `i/mixed` counts too: a file committed before `.gitattributes` can keep some CRLF lines.
    const notLfFiles = result.stdout
      .split('\n')
      .filter((line) => line.startsWith('i/crlf') || line.startsWith('i/mixed'));
    expect(notLfFiles).toEqual([]);
  });

  it('AC-01.19: the format check passes and leaves generated, vendored and owned files alone', async () => {
    const result = await run('pnpm exec prettier --check .');
    expect(result.exitCode).toBe(0);

    const ignored = readRepoFile('.prettierignore')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line !== '' && !line.startsWith('#'));
    for (const entry of [
      'node_modules',
      'dist',
      '.next',
      '.turbo',
      'coverage',
      'pnpm-lock.yaml',
      'CHANGELOG.md',
      '**/generated',
      'tests/repo/fixtures',
      '.specify',
      '.claude',
    ]) {
      expect(ignored).toContain(entry);
    }
  });

  it('AC-01.20: lint enforces the shared rules as errors in every package, and the web rules in the web app', async () => {
    // One file per package, so an override in any of them is caught.
    for (const file of [
      'apps/api/src/main.ts',
      'packages/contracts/src/index.ts',
      'tests/repo/support/run.ts',
    ]) {
      const rules = await eslintErrorRulesFor(file);
      const missing = ROOT_RULES.filter((rule) => !rules.includes(rule));
      expect({ file, missing }).toEqual({ file, missing: [] });
    }
    const webRules = await eslintErrorRulesFor('apps/web/app/page.tsx');
    expect(webRules).toEqual(expect.arrayContaining([...ROOT_RULES, ...WEB_RULES]));
  });

  it('FR-006: real .env files are ignored and never tracked, and the two examples agree', async () => {
    const ignored = await run('git check-ignore .env apps/api/.env');
    expect(ignored.stdout.split('\n').filter(Boolean)).toEqual(['.env', 'apps/api/.env']);

    const tracked = await run('git ls-files');
    const envFiles = tracked.stdout
      .split('\n')
      .filter((file) => /(^|\/)\.env(\..+)?$/.test(file) && !file.endsWith('.env.example'));
    expect(envFiles).toEqual([]);

    const compose = readEnvFile('.env.example');
    const api = readEnvFile('apps/api/.env.example');
    const databaseUrl = new URL(api.DATABASE_URL ?? '');
    expect({
      user: databaseUrl.username,
      password: databaseUrl.password,
      port: databaseUrl.port,
      database: databaseUrl.pathname.slice(1),
    }).toEqual({
      user: compose.POSTGRES_USER,
      password: compose.POSTGRES_PASSWORD,
      port: compose.POSTGRES_PORT,
      database: compose.POSTGRES_DB,
    });
  });
});
