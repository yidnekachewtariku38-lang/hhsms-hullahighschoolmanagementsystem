import type { UserRole } from './constants.ts';

export type ModuleKey =
  | 'dashboard'
  | 'students'
  | 'staff'
  | 'attendance'
  | 'academics'
  | 'finance'
  | 'registrar'
  | 'inventory'
  | 'library'
  | 'labs'
  | 'security'
  | 'clubs'
  | 'reports'
  | 'system'
  | 'users';

export type ActionKey = 'read' | 'write' | 'delete' | 'approve' | 'export' | 'admin';

const ALL_ACTIONS: ActionKey[] = ['read', 'write', 'delete', 'approve', 'export', 'admin'];
const RWE: ActionKey[] = ['read', 'write', 'export'];
const RWDE: ActionKey[] = ['read', 'write', 'delete', 'export'];
const R: ActionKey[] = ['read'];
const RE: ActionKey[] = ['read', 'export'];

export const ROLE_PERMISSIONS: Record<UserRole, Partial<Record<ModuleKey, ActionKey[]>>> = {
  PRINCIPAL_ADMIN: {
    dashboard: ALL_ACTIONS,
    students: ALL_ACTIONS,
    staff: ALL_ACTIONS,
    attendance: ALL_ACTIONS,
    academics: ALL_ACTIONS,
    finance: ALL_ACTIONS,
    registrar: ALL_ACTIONS,
    inventory: ALL_ACTIONS,
    library: ALL_ACTIONS,
    labs: ALL_ACTIONS,
    security: ALL_ACTIONS,
    clubs: ALL_ACTIONS,
    reports: ALL_ACTIONS,
    system: ALL_ACTIONS,
    users: ALL_ACTIONS,
  },
  VICE_PRINCIPAL: {
    dashboard: RE,
    students: RWDE,
    staff: RWDE,
    attendance: ALL_ACTIONS,
    academics: ALL_ACTIONS,
    finance: R,
    registrar: ['read', 'write', 'approve', 'export'],
    inventory: RE,
    library: RE,
    labs: RWDE,
    security: RWDE,
    clubs: RWDE,
    reports: RE,
    system: R,
  },
  REGISTRAR: {
    dashboard: R,
    students: RWDE,
    staff: R,
    attendance: RE,
    academics: RE,
    registrar: ALL_ACTIONS,
    security: RWE,
    reports: RE,
  },
  TEACHER: {
    dashboard: R,
    students: R,
    staff: R,
    attendance: RWE,
    academics: RWE,
    library: R,
    labs: RWE,
    clubs: RWE,
    reports: RE,
  },
  FINANCE_OFFICER: {
    dashboard: R,
    staff: R,
    finance: RWDE,
    inventory: R,
    reports: RE,
  },
  LIBRARIAN: {
    dashboard: R,
    students: R,
    staff: R,
    library: RWDE,
    reports: RE,
  },
  LAB_TECHNICIAN: {
    dashboard: R,
    students: R,
    labs: RWDE,
    inventory: R,
    reports: RE,
  },
  STOREKEEPER: {
    dashboard: R,
    staff: R,
    inventory: RWDE,
    labs: R,
    reports: RE,
  },
  SECURITY_OFFICER: {
    dashboard: R,
    students: R,
    staff: R,
    security: RWDE,
    attendance: R,
    reports: RE,
  },
  CLUB_COORDINATOR: {
    dashboard: R,
    students: R,
    clubs: RWDE,
    reports: RE,
  },
};

export function hasPermission(role: UserRole | null | undefined, module: ModuleKey, action: ActionKey): boolean {
  if (!role) return false;
  if (role === 'PRINCIPAL_ADMIN') return true;
  const allowed = ROLE_PERMISSIONS[role]?.[module];
  return Array.isArray(allowed) && allowed.includes(action);
}

export function canAccessModule(role: UserRole | null | undefined, module: ModuleKey): boolean {
  return hasPermission(role, module, 'read');
}
