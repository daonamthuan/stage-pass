import type { Config } from 'jest';
import { createDefaultEsmPreset } from 'ts-jest';

const shared = {
  ...createDefaultEsmPreset({ tsconfig: '<rootDir>/tsconfig.json' }),
  testEnvironment: 'node',
  // ESM sources import siblings as './x.js'; map those back to the .ts files.
  moduleNameMapper: { '^(\\.{1,2}/.*)\\.js$': '$1' },
} satisfies Config;

const config: Config = {
  projects: [
    { ...shared, displayName: 'unit', testMatch: ['<rootDir>/src/**/*.spec.ts'] },
    {
      ...shared,
      displayName: 'integration',
      testMatch: ['<rootDir>/test/**/*.int-spec.ts'],
      setupFilesAfterEnv: ['<rootDir>/test/setup-integration.ts'],
    },
    // Run only by `test:perf`, never by `test` or CI.
    {
      ...shared,
      displayName: 'perf',
      testMatch: ['<rootDir>/test/perf/**/*.perf-spec.ts'],
      setupFilesAfterEnv: ['<rootDir>/test/setup-integration.ts'],
    },
  ],
};

export default config;
