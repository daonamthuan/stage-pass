import { readFileSync } from 'node:fs';
import path from 'node:path';

import { parse } from 'yaml';

import { REPO_ROOT } from './support/run.js';

// User Story 3: the CI workflow runs every gate as its own job on every pull request and push
// to main, with no path filters (spec AC-01.10, FR-014, FR-015). Merge blocking and the green
// run on GitHub are checked by hand (FR-022, verification.md).

const WORKFLOW = '.github/workflows/ci.yml';

/** Each gate job and the root command it must run. */
const GATES: Record<string, string> = {
  lint: 'pnpm lint',
  format: 'pnpm format:check',
  typecheck: 'pnpm typecheck',
  test: 'pnpm test',
  contract: 'pnpm contract:check',
};

interface Step {
  run?: string;
}

interface Job {
  steps?: Step[];
}

interface Workflow {
  on?: Record<string, unknown>;
  jobs?: Record<string, Job>;
}

function readWorkflow(): { text: string; workflow: Workflow } {
  const text = readFileSync(path.join(REPO_ROOT, WORKFLOW), 'utf8');
  return { text, workflow: parse(text) as Workflow };
}

/** Every `run:` line of a job, split into single commands. */
function commandsOf(job: Job | undefined): string[] {
  return (job?.steps ?? [])
    .flatMap((step) => (step.run ?? '').split('\n'))
    .map((line) => line.trim())
    .filter((line) => line !== '');
}

describe('CI workflow (US-03)', () => {
  it('AC-01.10: runs on every pull request and every push to main, with no path filters', () => {
    const { text, workflow } = readWorkflow();

    expect(Object.keys(workflow.on ?? {}).sort()).toEqual(['pull_request', 'push']);
    expect(workflow.on?.push).toMatchObject({ branches: ['main'] });
    expect(text).not.toMatch(/^\s*paths(-ignore)?\s*:/m);
  });

  it('AC-01.10: has exactly the five gate jobs, each reported separately', () => {
    const { workflow } = readWorkflow();

    expect(Object.keys(workflow.jobs ?? {}).sort()).toEqual(Object.keys(GATES).sort());
  });

  it.each(Object.entries(GATES))(
    'AC-01.10: the %s job installs with the frozen lockfile and runs `%s`',
    (job, command) => {
      const commands = commandsOf(readWorkflow().workflow.jobs?.[job]);

      expect(commands).toContain('pnpm install --frozen-lockfile');
      expect(commands).toContain(command);
    },
  );
});
