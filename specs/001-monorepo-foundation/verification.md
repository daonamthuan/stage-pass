# Verification: Monorepo Foundation

Manual evidence for behaviour that exists only on GitHub (FR-022), plus the measured success criteria. Everything else is proven by automated tests named with their AC codes (FR-021).

Fill in each `TODO` with a link or a value, and the date checked.

## 1. A clean pull request shows five green checks (AC-01.10, FR-015)

- Pull request: TODO (link)
- The `lint`, `format`, `typecheck`, `test` and `contract` checks each appear separately and pass: TODO (screenshot or link to the checks tab)
- Checked on: TODO

## 2. Each failing gate blocks the merge (AC-01.16, SC-004)

One throwaway pull request per gate. Close them without merging afterwards. Some breaks are also caught by a second gate, because the gates check each other; the table says which.

| Gate        | Deliberate break                                                                                    | Expected red                    | Pull request | Matches? | Merge blocked? |
| ----------- | --------------------------------------------------------------------------------------------------- | ------------------------------- | ------------ | -------- | -------------- |
| `lint`      | add `console.log('x');` to `apps/api/src/main.ts`                                                   | `lint`                          | TODO         | TODO     | TODO           |
| `format`    | add extra spaces to a line in `apps/api/src/app.module.ts`                                          | `format`                        | TODO         | TODO     | TODO           |
| `typecheck` | in `apps/api/src/main.ts`, write `const port: string = config.apiPort;` and pass `port` to `listen` | `typecheck`, `test`, `contract` | TODO         | TODO     | TODO           |
| `test`      | change an expected value in `apps/api/src/config/env.schema.spec.ts`                                | `test`                          | TODO         | TODO     | TODO           |
| `contract`  | add `maxLength: 1` to `LivenessResponse.status` in `packages/contracts/openapi.yaml`                | `contract`, `test`              | TODO         | TODO     | TODO           |

A type error also breaks `pnpm build`, which the `test` job (before the repository checks) and the `contract` job both run. The `contract` break changes the contract, not the code: `maxLength` doesn't change the generated types, so `typecheck` stays green, but both the `contract` job and the AC-01.15 control check in the `test` job see that `"up"` is now too long.

## 3. Branch protection on `main`

- Required status checks: `lint`, `format`, `typecheck`, `test`, `contract`: TODO (screenshot of the rule)
- Linear history required (squash merge, ADR 0003): TODO
- Checked on: TODO

## 4. Code review (constitution Definition of Done)

- CodeRabbit is installed on the repository: ✅ it reviewed https://github.com/daonamthuan/stage-pass/pull/10 (2026-12-10)
- CodeRabbit's review of the feature pull request: TODO (link)

## 5. Measured success criteria

| Criterion | Target                                                               | Measured                                                              | How                                                        |
| --------- | -------------------------------------------------------------------- | --------------------------------------------------------------------- | ---------------------------------------------------------- |
| SC-001    | fresh clone to a passing local test run in under 15 minutes          | TODO                                                                  | T044: follow quickstart.md on a clean clone, timed         |
| SC-002    | full pull-request pipeline under 10 minutes for a one-package change | TODO                                                                  | T045: duration of the slowest job on the feature PR        |
| SC-003    | cached `pnpm build` under 25% of a cold `pnpm build --force`         | ✅ 4.0% (cold 19.8 s, cached 0.8 s and 0.7 s; 2026-12-10, Windows 11) | T044: both runs timed on the same machine                  |
| AC-01.18  | a file committed on Windows with CRLF is stored with LF              | ✅ `i/lf`, blob has `\n` only (`core.autocrlf=true`; 2026-12-10)      | T044: `git ls-files --eol` shows `i/lf` in a scratch clone |
