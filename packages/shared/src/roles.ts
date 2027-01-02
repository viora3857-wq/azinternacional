export const ROLES = ['student', 'teacher', 'admin', 'owner'] as const;
export type Role = (typeof ROLES)[number];

export const STAFF_ROLES: readonly Role[] = ['teacher', 'admin', 'owner'];
export const isStaff = (role: Role) => STAFF_ROLES.includes(role);
