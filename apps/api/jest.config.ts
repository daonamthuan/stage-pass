import type { Config } from 'jest';
import { createDefaultEsmPreset } from 'ts-jest';

const shared = {
  ...createDefaultEsmPreset({ tsconfig: '<rootDir>/tsconfig.json' }),
  testEnvironment: 'node',
  // ESM sources import siblings as './x.js'; map those back to the .ts files.
  moduleNameMapper: { '^(\\.{1,2}/.*)\\.js$': '$1' },
} satisfies Config;

// No `<rootDir>` in `testMatch`: on Windows it never matches below a dot folder (`.claude/`).
const config: Config = {
  projects: [
    { ...shared, displayName: 'unit', testMatch: ['**/src/**/*.spec.ts'] },
    {
      ...shared,
      displayName: 'integration',
      testMatch: ['**/test/**/*.int-spec.ts'],
      setupFilesAfterEnv: ['<rootDir>/test/setup-integration.ts'],
    },
  ],
};

export default config;
