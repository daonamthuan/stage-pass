import { readFileSync } from 'node:fs';
import path from 'node:path';

import { parse } from 'yaml';

import { REPO_ROOT } from './support/run.js';

// User Story 5: issue and pull request templates ask for what the SDD workflow needs
// (spec AC-01.21, AC-01.22, FR-019).

interface FormField {
  type: string;
  id?: string;
  attributes?: { label?: string; description?: string; placeholder?: string; value?: string };
  validations?: { required?: boolean };
}

interface IssueForm {
  body?: FormField[];
}

function readRepoFile(file: string): string {
  return readFileSync(path.join(REPO_ROOT, file), 'utf8');
}

/** All the text a contributor sees for one form field. */
function textOf(field: FormField | undefined): string {
  const { label = '', description = '', placeholder = '', value = '' } = field?.attributes ?? {};
  return [label, description, placeholder, value].join('\n');
}

/** The Definition of Done bullets from the constitution, read at test time so they can't drift. */
function definitionOfDone(): string[] {
  const lines = readRepoFile('.specify/memory/constitution.md').split(/\r?\n/);
  const start = lines.findIndex((line) => line.includes('**Definition of Done:**'));
  expect(start).toBeGreaterThanOrEqual(0);
  const items: string[] = [];
  for (const line of lines.slice(start + 1)) {
    const match = /^\s+- (.+)$/.exec(line);
    if (match?.[1] === undefined) {
      break;
    }
    items.push(match[1].trim());
  }
  return items;
}

describe('repository templates (US-05)', () => {
  it('AC-01.21: the user-story issue form asks for the story, coded ACs and the spec link', () => {
    const form = parse(readRepoFile('.github/ISSUE_TEMPLATE/user-story.yml')) as IssueForm;
    const fields = new Map((form.body ?? []).map((field) => [field.id, field]));

    for (const id of ['story', 'acceptance-criteria', 'spec']) {
      expect(fields.get(id)?.validations?.required).toBe(true);
    }
    expect(textOf(fields.get('story'))).toMatch(/As a .+ I want .+ so that/is);
    expect(textOf(fields.get('acceptance-criteria'))).toContain('AC-NN.M');
    expect(textOf(fields.get('spec'))).toMatch(/specs\/NNN-/);
  });

  it('AC-01.22: the pull request template asks for the spec, AC codes and the full Definition of Done', () => {
    const template = readRepoFile('.github/pull_request_template.md');
    const items = definitionOfDone();

    expect(template).toMatch(/^## Spec$/m);
    expect(template).toMatch(/^## Acceptance criteria covered$/m);
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) {
      expect(template).toContain(`- [ ] ${item}`);
    }
  });
});
