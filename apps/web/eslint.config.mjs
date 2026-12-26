import nextPlugin from '@next/eslint-plugin-next';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

import rootConfig from '../../eslint.config.mjs';

const NAMING_RULE = '@typescript-eslint/naming-convention';
const rootNaming = rootConfig.find((config) => config.rules?.[NAMING_RULE])?.rules[NAMING_RULE];
if (!Array.isArray(rootNaming)) {
  throw new Error(`Root ESLint config no longer defines ${NAMING_RULE}.`);
}

export default [
  ...rootConfig,
  { ignores: ['next-env.d.ts'] },
  {
    files: ['**/*.{ts,tsx}'],
    plugins: { '@next/next': nextPlugin, react, 'react-hooks': reactHooks },
    languageOptions: { globals: { ...globals.browser } },
    settings: {
      react: { version: '19' },
      next: { rootDir: import.meta.dirname },
    },
    rules: {
      ...nextPlugin.configs['core-web-vitals'].rules,
      ...reactHooks.configs.flat.recommended.rules,
      'react/no-danger': 'error', // SEC-XSS-001
      // React components are functions named in PascalCase.
      [NAMING_RULE]: [...rootNaming, { selector: 'function', format: ['camelCase', 'PascalCase'] }],
    },
  },
];
