import { ROLES } from './role.js';
import { RoleChangeParamsSchema, RoleChangeRequestSchema } from './users.schemas.js';

describe('RoleChangeRequestSchema: contract boundaries (research R6)', () => {
  it.each(ROLES)('accepts the role %s', (role) => {
    expect(RoleChangeRequestSchema.parse({ role })).toEqual({ role });
  });

  it.each([
    ['a role that does not exist', { role: 'superuser' }],
    ['another letter case', { role: 'Admin' }],
    ['no role', {}],
    ['an unknown field', { role: 'admin', email: 'ana@example.com' }],
  ])('refuses %s', (_case, body) => {
    expect(RoleChangeRequestSchema.safeParse(body).success).toBe(false);
  });
});

describe('RoleChangeParamsSchema', () => {
  it.each([
    ['6f1f0c5e-0b1c-4c55-9b6e-2f3d1f0a7c11', true],
    ['not-a-uuid', false],
    ['', false],
  ])('the user ID %j: accepted = %s', (userId, expected) => {
    expect(RoleChangeParamsSchema.safeParse({ userId }).success).toBe(expected);
  });
});
