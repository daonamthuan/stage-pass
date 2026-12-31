import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import jest from 'eslint-plugin-jest';
import simpleImportSort from 'eslint-plugin-simple-import-sort';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const MAX_PARAMS = 3;
const tooManyParams = `[params.length>${MAX_PARAMS}]`;

const change = '/^(update|updateMany|updateManyAndReturn)$/';
const withoutUser = ':not(:has(> Property[key.name="updatedBy"]))';
const changeWithoutUser = `:matches(CallExpression[callee.property.name=${change}], Property[key.name=${change}], Property[key.name=${change}] > ArrayExpression) > ObjectExpression > Property[key.name="data"] > ObjectExpression${withoutUser}`;
// Inside another write, Prisma also takes `update: { … }` without `data`. In an upsert, it stands next to `create`.
const shortChangeWithoutUser = `ObjectExpression:not(:has(> Property[key.name="create"])) > Property[key.name="update"] > ObjectExpression:not(:has(> Property[key.name="data"]))${withoutUser}`;

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.next/**',
      '**/.turbo/**',
      '**/coverage/**',
      '**/generated/**',
      'tests/repo/fixtures/**', // deliberate violations, see TS-TEST-002
      '.specify/**',
      '.claude/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
      globals: { ...globals.node },
    },
    plugins: { 'simple-import-sort': simpleImportSort },
    rules: {
      // Imports
      'simple-import-sort/imports': 'error',
      'simple-import-sort/exports': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',

      // Types
      '@typescript-eslint/explicit-module-boundary-types': 'error',
      '@typescript-eslint/consistent-type-definitions': ['error', 'interface'],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],

      // Async correctness (TS-ASYNC-001)
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/return-await': ['error', 'in-try-catch'],
      '@typescript-eslint/promise-function-async': 'error',

      // State machines (TS-STATE-001)
      '@typescript-eslint/switch-exhaustiveness-check': [
        'error',
        { considerDefaultExhaustiveForUnions: false, requireDefaultForNonUnion: true },
      ],

      // Naming (TS-NAMING-*)
      '@typescript-eslint/naming-convention': [
        'error',
        { selector: 'default', format: ['camelCase'], leadingUnderscore: 'forbid' },
        { selector: 'parameter', format: ['camelCase'], leadingUnderscore: 'allow' },
        { selector: 'variable', format: ['camelCase', 'UPPER_CASE', 'PascalCase'] },
        {
          selector: 'variable',
          types: ['boolean'],
          format: ['PascalCase'],
          prefix: ['is', 'has', 'should', 'can', 'did', 'will'],
        },
        { selector: 'typeLike', format: ['PascalCase'] },
        { selector: 'enumMember', format: ['PascalCase', 'UPPER_CASE'] },
        { selector: 'import', format: null },
        // Environment variables
        { selector: 'objectLiteralProperty', format: ['camelCase', 'UPPER_CASE'] },
        // HTTP headers, Kafka header keys and similar external names
        { selector: 'objectLiteralProperty', modifiers: ['requiresQuotes'], format: null },
        // node-postgres option
        {
          selector: 'objectLiteralProperty',
          filter: { regex: '^query_timeout$', match: true },
          format: null,
        },
      ],

      // General
      'no-console': 'error',
      'no-debugger': 'error',
      'eqeqeq': ['error', 'smart'],
      'no-var': 'error',
      'prefer-const': 'error',
      'object-shorthand': 'error',
      'no-param-reassign': ['error', { props: true }],
      'no-eval': 'error',
      'no-new-func': 'error',
      '@typescript-eslint/no-implied-eval': 'error',

      // NestJS has classes with the same names, whose message would not reach the client (ADR 0005)
      'no-restricted-imports': [
        'error',
        {
          name: '@nestjs/common',
          importNames: [
            'BadRequestException',
            'UnauthorizedException',
            'ForbiddenException',
            'NotFoundException',
            'ConflictException',
            'PayloadTooLargeException',
            'ServiceUnavailableException',
          ],
          message: 'Import it from common/errors/problem.exception.js instead.',
        },
      ],

      // Clean code (warnings)
      'max-depth': ['warn', 3],
      'complexity': ['warn', 10],
      'max-lines-per-function': ['warn', { max: 50, skipBlankLines: true, skipComments: true }],

      // CLEAN-PARAMS, SEC-DB-001, DB-WRITE-001 and TS-NAMING-012
      'no-restricted-syntax': [
        'error',
        {
          selector: `FunctionDeclaration${tooManyParams}, ArrowFunctionExpression${tooManyParams}, MethodDefinition[kind!='constructor'] > FunctionExpression${tooManyParams}`,
          message: `More than ${MAX_PARAMS} parameters: use a parameter object (CLEAN-PARAMS).`,
        },
        {
          selector: 'MemberExpression[property.name=/^\\$(queryRawUnsafe|executeRawUnsafe)$/]',
          message: 'Use the tagged $queryRaw / $executeRaw template instead (SEC-DB-001).',
        },
        {
          // Prisma makes updatedBy optional in a change, so the compiler accepts one without it.
          selector: `${changeWithoutUser}, ${shortChangeWithoutUser}`,
          message: 'Name the user who changes the row in updatedBy (DB-WRITE-001).',
        },
        {
          selector:
            'TSParameterProperty > Identifier[typeAnnotation.typeAnnotation.typeName.name=/Repository$/]:not([name=/Repo$/])',
          message: 'Name an injected repository after its class, ending in Repo (TS-NAMING-012).',
        },
        {
          selector:
            'TSParameterProperty > Identifier[typeAnnotation.typeAnnotation.typeName.name=/^(?!Prisma).*Service$/]:not([name=/Service$/])',
          message: 'Name an injected service after its class, ending in Service (TS-NAMING-012).',
        },
      ],
    },
  },
  {
    // NestJS types its options as a class but documents plain objects; the rule has no allowlist.
    files: ['apps/api/src/main.ts', 'apps/api/src/common/http/app-options.ts'],
    rules: { '@typescript-eslint/no-unsafe-class-instance-assignment': 'off' },
  },
  {
    // NestJS modules are decorated empty classes.
    files: ['**/*.module.ts'],
    rules: { '@typescript-eslint/no-extraneous-class': ['error', { allowWithDecorator: true }] },
  },
  {
    // Unit, integration and repository-check tests (Jest), see TS-TEST-002.
    files: [
      '**/*.spec.ts',
      '**/*.int-spec.ts',
      '**/*.check.ts',
      '**/test/**/*.ts',
      'tests/repo/**/*.ts',
    ],
    ...jest.configs['flat/recommended'],
    rules: {
      ...jest.configs['flat/recommended'].rules,
      'jest/no-focused-tests': 'error',
      'jest/valid-title': 'error',
      'jest/expect-expect': [
        'warn',
        { assertFunctionNames: ['expect', 'expectProblem', 'expectSuccess'] },
      ],
      '@typescript-eslint/unbound-method': 'off',
      'jest/unbound-method': 'error',
      '@typescript-eslint/no-unsafe-assignment': 'warn',
      '@typescript-eslint/no-unsafe-member-access': 'warn',
      'max-lines-per-function': 'off',
    },
  },
  {
    files: ['scripts/**', '**/*.config.{js,mjs,cjs,ts}'],
    rules: { 'no-console': 'off' },
  },
  {
    files: ['**/*.{js,mjs,cjs}'],
    ...tseslint.configs.disableTypeChecked,
  },
  prettier, // turns off rules that conflict with Prettier
  // eslint-config-prettier also disables `curly`; 'all' is safe with Prettier, so turn it back on.
  { rules: { curly: ['error', 'all'] } },
);
