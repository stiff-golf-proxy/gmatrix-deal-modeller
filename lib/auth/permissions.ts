/**
 * Role permissions (brief §3). One table used by pages, server actions, API routes and — later —
 * the AI Advisor, so chat can never do more than the user could by hand.
 */

export type Role = 'ADMIN' | 'MANAGEMENT' | 'SALES';

export const PERMISSIONS = {
  'deals.create': ['ADMIN', 'MANAGEMENT', 'SALES'],
  'deals.viewAll': ['ADMIN', 'MANAGEMENT'],
  'deals.approve': ['ADMIN', 'MANAGEMENT'],
  'deals.pushToDraftSmith': ['ADMIN', 'MANAGEMENT', 'SALES'], // still gated by approval rules
  'resellers.viewAll': ['ADMIN', 'MANAGEMENT'],
  'products.edit': ['ADMIN'],
  'customers.edit': ['ADMIN', 'MANAGEMENT', 'SALES'],
  'internalFigures.view': ['ADMIN', 'MANAGEMENT', 'SALES'], // cost, margin, funding — hidden in Customer mode
  'settings.view': ['ADMIN', 'MANAGEMENT'],
  'settings.edit': ['ADMIN'],
  'assumptions.edit': ['ADMIN', 'MANAGEMENT'],
  'overheads.edit': ['ADMIN', 'MANAGEMENT'],
  'users.manage': ['ADMIN'],
  'audit.view': ['ADMIN', 'MANAGEMENT'],
  'strategy.view': ['ADMIN', 'MANAGEMENT'], // group structure, JVs, IP — not for Sales
  'strategy.edit': ['ADMIN', 'MANAGEMENT'],
  'research.view': ['ADMIN', 'MANAGEMENT'], // market research: country ranking, profiles, reseller search
  'research.edit': ['ADMIN', 'MANAGEMENT'],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: Role | undefined | null, permission: Permission): boolean {
  return !!role && (PERMISSIONS[permission] as readonly Role[]).includes(role);
}

export class ForbiddenError extends Error {
  constructor(public permission: Permission) {
    super('You don’t have permission to do that.');
  }
}

export function assertCan(role: Role | undefined | null, permission: Permission): void {
  if (!can(role, permission)) throw new ForbiddenError(permission);
}

export const ROLE_LABEL: Record<Role, string> = { ADMIN: 'Admin', MANAGEMENT: 'Management', SALES: 'Sales' };
