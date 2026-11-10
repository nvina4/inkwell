export const ROLES = ['owner', 'editor', 'viewer'] as const;
export type Role = (typeof ROLES)[number];

/** True if `value` is one of the three roles. Use it to check untrusted input. */
export function isRole(value: unknown): value is Role {
  return ROLES.some((role) => role === value);
}
