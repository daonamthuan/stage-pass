# Repository-check fixtures

Each folder holds one deliberate violation of one quality gate (ADR 0002, TS-TEST-002).
The real gates ignore this folder (`.prettierignore`, the ESLint `ignores`, the
`tests/repo` tsconfig `exclude` and Jest `testPathIgnorePatterns`). `gates.check.ts` and
`contract.check.ts` point each tool at its fixture and assert that it fails.

Do not fix these files.
