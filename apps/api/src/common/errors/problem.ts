import type { components } from '@stagepass/contracts';

export type Problem = components['schemas']['Problem'];
export type FieldError = components['schemas']['FieldError'];

export const PROBLEM_CONTENT_TYPE = 'application/problem+json';
