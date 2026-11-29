import type { AppRoute, CompanyRole } from '@/types/domain';

export const ROLE_LABELS: Record<CompanyRole, string> = {
  owner: 'Proprietário',
  admin: 'Administrador',
  technician: 'Técnico',
  cashier: 'Operador / Caixa',
  viewer: 'Somente Leitura',
};

const ROUTE_ACCESS_MAP: Record<AppRoute, CompanyRole[]> = {
  dashboard: ['owner', 'admin', 'technician', 'cashier', 'viewer'],
  'service-orders': ['owner', 'admin', 'technician', 'cashier', 'viewer'],
  pos: ['owner', 'admin', 'cashier'],
  products: ['owner', 'admin', 'technician', 'cashier', 'viewer'],
  customers: ['owner', 'admin', 'technician', 'cashier', 'viewer'],
  suppliers: ['owner', 'admin'],
  finance: ['owner', 'admin'],
  subscriptions: ['owner', 'admin'],
  reports: ['owner', 'admin'],
  import: ['owner', 'admin'],
  settings: ['owner', 'admin'],
};

export function canAccessRoute(role: CompanyRole | undefined, route: AppRoute): boolean {
  const effectiveRole: CompanyRole = role || 'owner';
  return ROUTE_ACCESS_MAP[route].includes(effectiveRole);
}

export function canViewFinancials(role: CompanyRole | undefined): boolean {
  const effectiveRole: CompanyRole = role || 'owner';
  return effectiveRole === 'owner' || effectiveRole === 'admin';
}

export function canEditCatalogOrOrders(role: CompanyRole | undefined): boolean {
  const effectiveRole: CompanyRole = role || 'owner';
  return effectiveRole !== 'viewer';
}
