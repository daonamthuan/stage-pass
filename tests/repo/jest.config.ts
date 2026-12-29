import type { Config } from 'jest';
import { createDefaultEsmPreset } from 'ts-jest';

const CHECK_TIMEOUT_MS = 600_000;

const config: Config = {
  ...createDefaultEsmPreset({ tsconfig: '<rootDir>/tsconfig.json' }),
  testEnvironment: 'node',
  testMatch: ['**/*.check.ts'],
  testPathIgnorePatterns: ['/node_modules/', '/fixtures/'],
  moduleNameMapper: { '^(\\.{1,2}/.*)\\.js$': '$1' },
  testTimeout: CHECK_TIMEOUT_MS,
  // Checks share one working tree (lockfile, build output, Turbo cache), so run files one at a time.
  maxWorkers: 1,
};

export default config;
