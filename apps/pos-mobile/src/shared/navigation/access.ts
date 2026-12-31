import { entitlementsForRole, normalizeRole } from '@indyzai/pos-permissions';
export type StoreAccessRole = 'cashier' | 'manager' | 'member';

export function resolveStoreAccessRole(tenantRole: unknown, accountRole?: unknown): StoreAccessRole {
  if (entitlementsForRole(tenantRole, accountRole, 'pos').has('manager.actions')) return 'manager';
  return normalizeRole(tenantRole) === 'member' ? 'member' : 'cashier';
}

export const permitsManagerMenu = (role: StoreAccessRole) => role === 'manager';
