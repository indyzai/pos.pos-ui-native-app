import type { Href } from 'expo-router';
import type { LucideIcon } from 'lucide-react-native';
import {
  ClipboardCheck,
  History,
  Package,
  Printer,
  ReceiptText,
  Settings,
  ShoppingCart,
  Users,
} from 'lucide-react-native';
import { heldPermissions } from '@indyzai/pos-permissions';
import { resolveStoreAccessRole, type StoreAccessRole } from './access';
import { isRouteFeatureEnabled, type FeatureToggles } from '@indyzai/feature-flags';
export { resolveStoreAccessRole };

export type AppNavigationItem = {
  label: string;
  icon: LucideIcon;
  href: Href;
  children?: AppNavigationItem[];
  surfaces?: readonly ('pos' | 'admin')[];
  /** The auth-service permissions that open the page; any one of them is enough. */
  permissions?: readonly string[];
};

export function navigationItemsForRole(
  items: readonly AppNavigationItem[],
  role: StoreAccessRole,
  flags?: FeatureToggles,
  granted?: readonly string[],
) {
  const held = heldPermissions(role, role, 'pos', granted);
  return items.flatMap((item): AppNavigationItem[] => {
    if (item.children) {
      const children = navigationItemsForRole(item.children, role, flags, granted);
      return children.length ? [{ ...item, href: children[0].href, children }] : [];
    }
    if (item.surfaces && !item.surfaces.includes('pos')) return [];
    const path = typeof item.href === 'string' ? item.href : item.href.pathname;
    const visible =
      (!item.permissions || item.permissions.some((code) => held.includes(code))) &&
      (!flags || isRouteFeatureEnabled(path, flags));
    return visible ? [item] : [];
  });
}

// The counter's pages only. Purchasing, logistics, scrap, reports and business setup live in the admin app.
const modulePages: AppNavigationItem[] = [
  {
    label: 'Products',
    icon: Package,
    href: '/inventory',
    permissions: ['product.manage', 'price.manage', 'stock.adjust'],
  },
  { label: 'New sale', icon: ShoppingCart, href: '/billing', permissions: ['sales.create'] },
  { label: 'Printers', icon: Printer, href: '/printers', permissions: ['sales.create', 'counter.manage'] },
  { label: 'Shift history', icon: History, href: '/shifts', permissions: ['till.daily_close'] },
  {
    label: 'Stock count',
    icon: ClipboardCheck,
    href: '/inventory-reconciliation',
    permissions: ['stock.count'],
  },
  { label: 'Customers', icon: Users, href: '/customers', permissions: ['party.manage'] },
  { label: 'Orders', icon: ReceiptText, href: '/orders', permissions: ['sales.view_all', 'sales.refund'] },
  { label: 'General', icon: Settings, href: '/settings' },
];

const page = (path: string) => modulePages.filter((item) => String(item.href) === path);
const group = (label: string, icon: LucideIcon, children: AppNavigationItem[]): AppNavigationItem => ({
  label,
  icon,
  href: children[0].href,
  children,
});
const pages = (paths: string[]) => paths.flatMap(page);
const sale = page('/billing')[0];
const sales = group('Sales', ReceiptText, pages(['/orders', '/shifts']));
const inventory = group('Inventory', Package, pages(['/inventory', '/inventory-reconciliation']));
const customers = page('/customers')[0];
const settings = group('Settings', Settings, pages(['/settings', '/printers']));

/** The web app's counter menu, in its order: the tablet sidebar and the phone's More sheet. */
export const moreNavigationItems: AppNavigationItem[] = [sale, sales, inventory, customers, settings];

/** The destinations in the phone's bottom dock, as on the web. */
export const primaryNavigationItems: AppNavigationItem[] = [sale, sales, inventory, customers];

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
