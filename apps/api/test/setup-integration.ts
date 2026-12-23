import { jest } from '@jest/globals';

// Set here because Jest ignores `testTimeout` inside a project config.
const INTEGRATION_TIMEOUT_MS = 120_000;

jest.setTimeout(INTEGRATION_TIMEOUT_MS);
