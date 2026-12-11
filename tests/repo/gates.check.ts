import { run } from './support/run.js';

// User Story 3: each quality gate fails on a deliberate violation and says what is wrong
// (spec AC-01.11 to AC-01.14, FR-021). The fixtures are ignored by the real gates, so each
// check points the tool at its fixture explicitly.

const FIXTURES = 'tests/repo/fixtures';

/** Output of both streams: ESLint and Prettier report on stdout, Jest and tsc on either. */
function outputOf(result: { stdout: string; stderr: string }): string {
  return `${result.stdout}\n${result.stderr}`;
}

describe('quality gates (US-03)', () => {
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
