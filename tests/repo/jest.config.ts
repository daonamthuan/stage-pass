import type { Config } from 'jest';
import { createDefaultEsmPreset } from 'ts-jest';

// Checks run real installs, builds and containers, which can take minutes.
const CHECK_TIMEOUT_MS = 600_000;

const config: Config = {
  ...createDefaultEsmPreset({ tsconfig: '<rootDir>/tsconfig.json' }),
  testEnvironment: 'node',
  // No `<rootDir>` in patterns: on Windows it never matches below a dot folder (`.claude/`).
  testMatch: ['**/*.check.ts'],
  // Deliberate violations: the checks point tools at them explicitly (ADR 0002).
  testPathIgnorePatterns: ['/node_modules/', '/fixtures/'],
  // ESM sources import siblings as './x.js'; map those back to the .ts files.
  moduleNameMapper: { '^(\\.{1,2}/.*)\\.js$': '$1' },
  testTimeout: CHECK_TIMEOUT_MS,
  // Checks share one working tree (lockfile, build output, Turbo cache), so run files one at a time.
  maxWorkers: 1,
};

export default config;
