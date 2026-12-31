import type { Href } from 'expo-router';
import type { LucideIcon } from 'lucide-react-native';
import { isRouteFeatureEnabled, type FeatureToggles } from '@indyzai/feature-flags';
import {
  ArrowLeftRight,
  Building2,
  CreditCard,
  FileText,
  History,
  Landmark,
  Monitor,
  PackageMinus,
  PackagePlus,
  Recycle,
  Table2,
  Tags,
  TriangleAlert,
  Truck,
  UserRoundCog,
  ClipboardCheck,
  Package,
  Printer,
  ShoppingBag,
  ReceiptText,
  Settings,
  Users,
  ChartColumn,
  Tag,
} from 'lucide-react-native';
import { type Entitlement, hasEntitlement } from '@indyzai/pos-permissions';

export type AppNavigationItem = {
  label: string;
  icon: LucideIcon;
  href: Href;
  children?: AppNavigationItem[];
  surfaces?: readonly ('pos' | 'admin')[];
  entitlement?: Entitlement;
};

export function visibleNavigationItems(
  items: readonly AppNavigationItem[],
  flags: FeatureToggles,
  tenantRole?: unknown,
  accountRole?: unknown,
  granted?: readonly string[],
) {
  return items.flatMap((item): AppNavigationItem[] => {
    if (item.children) {
      const children = visibleNavigationItems(item.children, flags, tenantRole, accountRole, granted);
      return children.length ? [{ ...item, href: children[0].href, children }] : [];
    }
    if (item.surfaces && !item.surfaces.includes('admin')) return [];
    const visible =
      isRouteFeatureEnabled(typeof item.href === 'string' ? item.href : item.href.pathname, flags) &&
      (!item.entitlement || hasEntitlement(item.entitlement, tenantRole, accountRole, 'admin', granted));
    return visible ? [item] : [];
  });
}

const modulePages: AppNavigationItem[] = [
  { label: 'Products', icon: Package, href: '/inventory', entitlement: 'inventory.view' },
  { label: 'Reports', icon: ChartColumn, href: '/reports', entitlement: 'reports.view' },
  { label: 'Users', icon: Users, href: '/team', entitlement: 'organization.manage' },
  { label: 'Orders', icon: ReceiptText, href: '/orders', entitlement: 'reports.view' },
  { label: 'Printers', icon: Printer, href: '/printers', entitlement: 'organization.manage' },
  {
    label: 'Vendors',
    icon: Users,
    href: '/scrap-vendors',
    entitlement: 'manager.actions',
  },
  {
    label: 'Stock transfers',
    icon: ArrowLeftRight,
    href: '/transfers',
    entitlement: 'inventory.transfer',
  },
  { label: 'Needs a manager', icon: TriangleAlert, href: '/attention', entitlement: 'manager.actions' },
  { label: 'Shift history', icon: History, href: '/shifts', entitlement: 'reports.view' },
  { label: 'Waybills', icon: FileText, href: '/waybills', entitlement: 'manager.actions' },
  {
    label: 'Shipping bills',
    icon: Truck,
    href: '/shipping-bills',
    entitlement: 'manager.actions',
  },
  {
    label: 'Scrap inventory',
    icon: Recycle,
    href: '/scrap',
    entitlement: 'manager.actions',
  },
  {
    label: 'Scrap purchases',
    icon: PackagePlus,
    href: '/scrap-purchases',
    entitlement: 'manager.actions',
  },
  {
    label: 'Scrap categories',
    icon: Tags,
    href: '/scrap-categories',
    entitlement: 'manager.actions',
  },
  {
    label: 'Scrap sales',
    icon: PackageMinus,
    href: '/scrap-sales',
    entitlement: 'manager.actions',
  },
  { label: 'Payment methods', icon: CreditCard, href: '/payment-methods', entitlement: 'manager.actions' },
  { label: 'Bank accounts', icon: Landmark, href: '/bank-accounts', entitlement: 'manager.actions' },
  { label: 'Branches', icon: Building2, href: '/branches', entitlement: 'organization.manage' },
  { label: 'Counters', icon: Monitor, href: '/counters', entitlement: 'organization.manage' },
  { label: 'Restaurant tables', icon: Table2, href: '/tables', entitlement: 'organization.manage' },
  {
    label: 'Staff assignments',
    icon: UserRoundCog,
    href: '/staff-assignments',
    entitlement: 'organization.manage',
  },

  {
    label: 'Stock count',
    icon: ClipboardCheck,
    href: '/inventory-reconciliation',
    entitlement: 'inventory.reconcile',
  },
  {
    label: 'Purchases',
    icon: ShoppingBag,
    href: '/purchases',
    entitlement: 'purchases.view',
  },
  { label: 'Customers', icon: Users, href: '/customers', entitlement: 'organization.manage' },
  { label: 'Catalog', icon: Tag, href: '/catalog-setup', entitlement: 'organization.manage' },
  { label: 'General', icon: Settings, href: '/settings', entitlement: 'organization.manage' },
];

const page = (path: string) => modulePages.filter((item) => String(item.href) === path);
const group = (label: string, icon: LucideIcon, children: AppNavigationItem[]): AppNavigationItem => ({
  label,
  icon,
  href: children[0].href,
  children,
});
const pages = (paths: string[]) => paths.flatMap(page);
const scrapModule = group(
  'Scrap',
  Recycle,
  pages(['/scrap', '/scrap-purchases', '/scrap-sales', '/scrap-categories', '/scrap-vendors']),
);
const sales = group('Sales', ReceiptText, pages(['/orders', '/shifts', '/attention']));
const inventory = group('Inventory', Package, [
  ...pages(['/inventory', '/inventory-reconciliation', '/transfers', '/waybills', '/shipping-bills']),
  scrapModule,
]);
const customers = page('/customers')[0];
const reports = page('/reports')[0];
const settings = group(
  'Settings',
  Settings,
  pages([
    '/settings',
    '/team',
    '/branches',
    '/counters',
    '/tables',
    '/staff-assignments',
    '/printers',
    '/payment-methods',
    '/bank-accounts',
  ]),
);

/** The web app's menu with Reports moved first: the tablet sidebar and the phone's More sheet. */
export const moreNavigationItems: AppNavigationItem[] = [
  reports,
  sales,
  ...page('/catalog-setup'),
  inventory,
  ...page('/purchases'),
  customers,
  settings,
];

/** The destinations in the phone's bottom dock, as on the web. */
export const primaryNavigationItems: AppNavigationItem[] = [reports, sales, inventory, customers];

export const tabletNavigationItems = moreNavigationItems;

export function isNavigationItemActive(pathname: string, href: Href): boolean {
  const target = typeof href === 'string' ? href : href.pathname;
  return pathname === target || (target !== '/' && pathname.startsWith(`${target}/`));
}

/** Check permitted destinations, including every page exposed as a module tab. */
export function isNavigationRouteAllowed(pathname: string, items: readonly AppNavigationItem[]): boolean {
  return items.some((item) =>
    item.children
      ? isNavigationRouteAllowed(pathname, item.children)
      : isNavigationItemActive(pathname, item.href),
  );
}
