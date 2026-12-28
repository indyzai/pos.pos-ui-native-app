import { expect, mock, test } from 'bun:test';
const iconNames = [
  'ArrowLeftRight',
  'Building2',
  'ChartColumn',
  'ClipboardCheck',
  'CreditCard',
  'FileText',
  'History',
  'Landmark',
  'Monitor',
  'Package',
  'PackageMinus',
  'PackagePlus',
  'Printer',
  'ReceiptText',
  'Recycle',
  'Settings',
  'ShoppingBag',
  'ShoppingCart',
  'Table2',
  'Tag',
  'Tags',
  'TriangleAlert',
  'Truck',
  'UserRoundCog',
  'Users',
];
mock.module('lucide-react-native', () => Object.fromEntries(iconNames.map((name) => [name, () => null])));
const pos = await import('../../../src/shared/navigation/routes');
const admin = await import('../../../../admin-mobile/src/shared/navigation/routes');
const { resolveFeatureToggles, applyBranchAvailability } = await import('@indyzai/feature-flags');
const { isNavigationGroupActive } = await import(
  '../../../../../vendor/pos-ui-shared/packages-native/ui-native/src/navigation/types'
);
const flags = resolveFeatureToggles({ businessType: 'RESTAURANT' });

const leaves = (items) => items.flatMap((item) => (item.children ? leaves(item.children) : [item]));
const inventoryOf = (items) => items.find((item) => item.label === 'Inventory');
const scrapOf = (items) => inventoryOf(items).children.find((item) => item.label === 'Scrap');

test('both menus follow the web order and expose every destination once', () => {
  expect(pos.moreNavigationItems.map((item) => item.label)).toEqual([
    'New sale',
    'Sales',
    'Inventory',
    'Customers',
    'Settings',
  ]);
  expect(admin.moreNavigationItems.map((item) => item.label)).toEqual([
    'Reports',
    'Sales',
    'Catalog',
    'Inventory',
    'Purchases',
    'Customers',
    'Settings',
  ]);
  expect(pos.primaryNavigationItems.map((item) => item.label)).toEqual([
    'New sale',
    'Sales',
    'Inventory',
    'Customers',
  ]);
  for (const routes of [pos, admin]) {
    const paths = leaves(routes.moreNavigationItems).map((item) => String(item.href));
    expect(new Set(paths).size).toBe(paths.length);
  }
  expect(scrapOf(admin.moreNavigationItems).children.map((item) => item.href)).toEqual([
    '/scrap',
    '/scrap-purchases',
    '/scrap-sales',
    '/scrap-categories',
    '/scrap-vendors',
  ]);
});
test('permissions and flags filter nested pages and remove empty groups', () => {
  const cashier = pos.navigationItemsForRole(pos.moreNavigationItems, 'cashier', flags);
  expect(leaves(cashier).some((item) => ['/scrap', '/bank-accounts', '/waybills'].includes(item.href))).toBe(
    false,
  );
  const manager = admin.visibleNavigationItems(
    admin.moreNavigationItems,
    { ...flags, stockTransfers: false, scrap: false, waybills: false },
    'admin',
    'admin',
  );
  expect(leaves(manager).some((item) => ['/scrap', '/transfers', '/waybills'].includes(item.href))).toBe(
    false,
  );
  expect(inventoryOf(manager).href).toBe('/inventory');
  const settings = admin
    .visibleNavigationItems(admin.moreNavigationItems, { ...flags, multiBranch: false }, 'admin', 'admin')
    .find((item) => item.label === 'Settings');
  expect(settings.children.some((item) => item.href === '/branches')).toBe(false);
  expect(settings.children.some((item) => item.href === '/tables')).toBe(true);
});
test('a destination inside a group keeps the group active', () => {
  const inventory = inventoryOf(admin.moreNavigationItems);
  const active = (path) => (href) => admin.isNavigationItemActive(path, href);
  expect(isNavigationGroupActive(inventory, active('/scrap-sales'))).toBe(true);
  expect(isNavigationGroupActive(inventory, active('/customers'))).toBe(false);
});

test('route guards allow every enabled module tab instead of redirecting non-first tabs', () => {
  const posItems = pos.navigationItemsForRole(
    [...pos.primaryNavigationItems, ...pos.moreNavigationItems],
    'manager',
    flags,
  );
  const adminItems = admin.visibleNavigationItems(
    [...admin.primaryNavigationItems, ...admin.moreNavigationItems],
    flags,
    'admin',
    'admin',
  );
  for (const [routes, items] of [
    [pos, posItems],
    [admin, adminItems],
  ]) {
    for (const item of leaves(items)) {
      expect(routes.isNavigationRouteAllowed(String(item.href), items)).toBe(true);
    }
    expect(routes.isNavigationRouteAllowed('/not-a-route', items)).toBe(false);
    expect(routes.isNavigationRouteAllowed('/bank-accounts-unrelated', items)).toBe(false);
  }
  expect(pos.isNavigationRouteAllowed('/inventory-reconciliation', posItems)).toBe(true);
  expect(admin.isNavigationRouteAllowed('/staff-assignments', adminItems)).toBe(true);
});
test('route guards still reject tabs hidden by permissions or business features', () => {
  const cashier = pos.navigationItemsForRole(pos.moreNavigationItems, 'cashier', flags);
  expect(pos.isNavigationRouteAllowed('/bank-accounts', cashier)).toBe(false);
  expect(pos.isNavigationRouteAllowed('/scrap-sales', cashier)).toBe(false);
  const disabled = { ...flags, scrap: false, waybills: false, multiBranch: false };
  for (const [routes, items] of [
    [pos, pos.navigationItemsForRole(pos.moreNavigationItems, 'manager', disabled)],
    [admin, admin.visibleNavigationItems(admin.moreNavigationItems, disabled, 'admin', 'admin')],
  ]) {
    expect(routes.isNavigationRouteAllowed('/scrap-vendors', items)).toBe(false);
    expect(routes.isNavigationRouteAllowed('/shipping-bills', items)).toBe(false);
  }
});

test('stock transfer tabs and routes require multiple distinct branches', () => {
  for (const branches of [
    undefined,
    [],
    [{ id: '1' }],
    [{ id: '1' }, { id: '1' }],
    [{ id: '1' }, { id: '2', isActive: false }],
  ]) {
    const limited = applyBranchAvailability(flags, branches);
    const posItems = pos.navigationItemsForRole(pos.moreNavigationItems, 'manager', limited);
    const adminItems = admin.visibleNavigationItems(admin.moreNavigationItems, limited, 'admin', 'admin');
    expect(pos.isNavigationRouteAllowed('/transfers', posItems)).toBe(false);
    expect(admin.isNavigationRouteAllowed('/transfers', adminItems)).toBe(false);
    expect(pos.isNavigationRouteAllowed('/inventory-reconciliation', posItems)).toBe(true);
  }
  const multiple = [{ id: '1' }, { id: '2' }];
  expect(applyBranchAvailability(flags, multiple).stockTransfers).toBe(true);
  expect(applyBranchAvailability({ ...flags, stockTransfers: false }, multiple).stockTransfers).toBe(false);
  expect(applyBranchAvailability({ ...flags, multiBranch: false }, multiple).stockTransfers).toBe(false);
});

test('POS keeps counter work and Admin keeps management', () => {
  const posItems = pos.navigationItemsForRole(pos.moreNavigationItems, 'manager', flags);
  const adminItems = admin.visibleNavigationItems(admin.moreNavigationItems, flags, 'admin', 'admin');
  expect(leaves(posItems).map((item) => item.href)).toEqual([
    '/billing',
    '/orders',
    '/shifts',
    '/inventory',
    '/inventory-reconciliation',
    '/customers',
    '/settings',
    '/printers',
  ]);
  for (const route of [
    '/purchases',
    '/reports',
    '/transfers',
    '/waybills',
    '/shipping-bills',
    '/scrap',
    '/scrap-sales',
    '/payment-methods',
    '/bank-accounts',
    '/branches',
    '/counters',
    '/staff-assignments',
    '/catalog-setup',
  ]) {
    expect(pos.isNavigationRouteAllowed(route, posItems)).toBe(false);
    expect(admin.isNavigationRouteAllowed(route, adminItems)).toBe(true);
  }
});

test('Admin exposes every implemented module when its role and business features allow it', () => {
  const items = admin.visibleNavigationItems(admin.tabletNavigationItems, flags, 'admin', 'admin');
  const paths = [
    '/reports',
    '/inventory',
    '/orders',
    '/transfers',
    '/inventory-reconciliation',
    '/waybills',
    '/shipping-bills',
    '/scrap',
    '/scrap-purchases',
    '/scrap-sales',
    '/scrap-categories',
    '/scrap-vendors',
    '/payment-methods',
    '/bank-accounts',
    '/branches',
    '/counters',
    '/tables',
    '/staff-assignments',
    '/catalog-setup',
    '/shifts',
    '/customers',
    '/purchases',
    '/printers',
    '/settings',
    '/team',
  ];
  for (const path of paths) expect(admin.isNavigationRouteAllowed(path, items)).toBe(true);
  expect(items.filter((item) => item.children).map((item) => item.label)).toEqual([
    'Sales',
    'Inventory',
    'Settings',
  ]);
});
