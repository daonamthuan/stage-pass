import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { outputOf, REPO_ROOT, run } from './support/run.js';

// The real gates ignore the fixtures, so each check points its tool at one explicitly.

const FIXTURES = 'tests/repo/fixtures';

describe('quality gates (US-01)', () => {
  it('AC-01.11: lint fails on a coding-standard violation and names the file and rule', async () => {
    const result = await run(`pnpm exec eslint --no-ignore ${FIXTURES}/lint/violation.ts`);

    expect(result.exitCode).not.toBe(0);
    const output = outputOf(result);
    expect(output).toContain('violation.ts');
    expect(output).toContain('no-console');
    expect(output).toContain('@typescript-eslint/no-floating-promises');
  });

  it('AC-01.12: the format check fails on an unformatted file and names the file', async () => {
    const result = await run(
      `pnpm exec prettier --check --ignore-path= ${FIXTURES}/format/unformatted.ts`,
    );

    expect(result.exitCode).not.toBe(0);
    expect(outputOf(result)).toContain('unformatted.ts');
  });

  it('AC-01.13: the typecheck fails on a type error', async () => {
    const result = await run('pnpm exec tsc --noEmit -p fixtures/types', { cwd: 'tests/repo' });

    expect(result.exitCode).not.toBe(0);
    const output = outputOf(result);
    expect(output).toContain('type-error.ts');
    expect(output).toContain('TS2322');
  });

  it('AC-01.14: the test run fails when a test fails', async () => {
    const result = await run('pnpm exec jest --config fixtures/failing-test/jest.config.cjs', {
      cwd: 'tests/repo',
    });

    expect(result.exitCode).not.toBe(0);
    // The test itself must fail, not the suite crashing before it runs.
    const output = outputOf(result);
    expect(output).toContain('fails on purpose');
    expect(output).toMatch(/Tests:\s+1 failed/);
  });
});

interface LintedFile {
  messages: { line: number; message: string }[];
}

describe('changing a row without naming its user (US-42)', () => {
  it('AC-42.6: lint fails and names every such place, and no other', async () => {
    const file = `${FIXTURES}/lint/change-without-user.ts`;
    const source = await readFile(path.join(REPO_ROOT, file), 'utf8');
    const linesWithoutUser = source
      .split('\n')
      .flatMap((line, index) => (line.trimEnd().endsWith('// no user') ? [index + 1] : []));

    const result = await run(`pnpm exec eslint --no-ignore --format json ${file}`);

    expect(result.exitCode).not.toBe(0);
    const [linted] = JSON.parse(result.stdout) as [LintedFile];
    expect(linesWithoutUser).toHaveLength(6);
    expect(linted.messages.map(({ line }) => line)).toEqual(linesWithoutUser);
    for (const { message } of linted.messages) {
      expect(message).toContain('DB-WRITE-001');
    }
  });
});
