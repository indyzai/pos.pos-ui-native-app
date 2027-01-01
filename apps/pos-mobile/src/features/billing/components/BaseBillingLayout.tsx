import { PharmacyBatchDialog } from '@indyzai/feature-billing/native/PharmacyBatchDialog';
import {
  availableProductBatches,
  billingBatchSelection,
  billingProductBatches,
} from '@indyzai/feature-billing/domain/productBatches';
import { belowCostItems, customerDiscount } from '@indyzai/feature-billing/domain/customerPricing';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronUp } from 'lucide-react-native';
import {
  Animated,
  PanResponder,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useAppTheme } from '@indyzai/pos-ui-native';
import { useBottomNavigationClearance } from '@indyzai/pos-ui-native';
import { AppPressable } from '@indyzai/pos-ui-native';
import { AppBottomSheetShell } from '@indyzai/pos-ui-native';
import { CatalogToolbar, type CatalogSort } from '@indyzai/feature-billing/native/CatalogToolbar';
import { OrderCart } from '@indyzai/feature-billing/native/OrderCart';
import { ProductCatalog } from '@indyzai/feature-billing/native/ProductCatalog';
import { BarcodeScannerModal } from '@indyzai/pos-scanner-native/modal';
import { CheckoutDialog } from '@indyzai/feature-billing/native/CheckoutDialog';
import { ReceiptDialog, type ReceiptData } from '@indyzai/feature-billing/receipt-dialog';
import { billingApi } from '../billingApi';
import { triggerBillingOutboxWorker } from '../billingOutboxWorker';
import { useBillingData } from '../hooks/useBillingData';
import { useBillingCart } from '../hooks/useBillingCart';
import type {
  BillingOrderContext,
  CheckoutPayment,
  Customer,
  HeldOrder,
  PaymentMethod,
  Product,
  ProductBatch,
  ScrapExchange,
  ScrapKind,
} from '@indyzai/feature-billing/types/billing';
import { useAppHeader } from '@indyzai/pos-ui-native';
import { useAuthSession } from '@indyzai/pos-auth/session';
import { useFeatureToggles } from '@indyzai/feature-flags/react';
import { billingPolicy } from '@indyzai/feature-billing/domain/billingTotals';
import { useHeldOrders } from '../hooks/useHeldOrders';
import { HeldOrdersDialog } from '@indyzai/feature-billing/native/HeldOrdersDialog';
import { CustomerPickerDialog } from '@indyzai/feature-billing/native/CustomerPickerDialog';
import { AddInventoryItemModal } from '@indyzai/feature-inventory/item-modal';
import { inventoryApi } from '../../inventory/inventoryApi';
import { PettyCashDialog } from '@indyzai/feature-billing/native/PettyCashDialog';
import { counterSessionApi } from '../../counter-session/counterSessionApi';
import { printingApi } from '../../printing/printingApi';
import { receiptDocument } from '@indyzai/feature-printers/receiptDocument';
import { BillingModeBadge } from '@indyzai/feature-billing/native/BillingModeBadge';
import { ScrapExchangeDialog } from '@indyzai/feature-billing/native/ScrapExchangeDialog';
import { showSnackbar } from '@indyzai/pos-ui-native/snackbar';
import { usePermissions } from '@indyzai/pos-auth/permissions';
import { formatCurrency } from '@indyzai/pos-ui-native/currency';
import type { BillingModeConfig } from '@indyzai/feature-billing/domain/billingMode';
import { createLogger } from '@indyzai/pos-utils';

const logger = createLogger('Billing:ui');

type CartPage = 'cart' | 'customer' | 'held-orders' | 'petty-cash' | 'scrap' | 'checkout';
const useNativeAnimationDriver = Platform.OS !== 'web';
const cartPageTitles: Record<CartPage, string> = {
  cart: 'Current order',
  customer: 'Select customer',
  'held-orders': 'Held orders',
  'petty-cash': 'Petty cash',
  scrap: 'Customer scrap exchange',
  checkout: 'Checkout & payment',
};

export type BaseBillingLayoutProps = {
  mode: BillingModeConfig;
  headerSlot?: React.ReactNode;
  dialogsSlot?: (helpers: {
    cart: ReturnType<typeof useBillingCart>;
    currencyCode: string;
    products: Product[];
    billing: ReturnType<typeof useBillingData>;
  }) => React.ReactNode;
  pharmacyMode?: boolean;
  onSelectProduct?: (
    product: Product,
    helpers: {
      cart: ReturnType<typeof useBillingCart>;
      addStandardProduct: (p: Product) => void;
      billing: ReturnType<typeof useBillingData>;
    },
  ) => void | boolean;
  onBeforeCheckout?: (helpers: { cart: ReturnType<typeof useBillingCart>; customer?: Customer }) => boolean;
  buildOrderContext?: (helpers: {
    cart: ReturnType<typeof useBillingCart>;
    customer?: Customer;
  }) => BillingOrderContext | undefined;
  onOrderResumed?: (order: HeldOrder) => void;
  onOrderCleared?: () => void;
};

export function BaseBillingLayout({
  mode,
  headerSlot,
  dialogsSlot,
  pharmacyMode,
  onSelectProduct,
  onBeforeCheckout,
  buildOrderContext,
  onOrderResumed,
  onOrderCleared,
}: BaseBillingLayoutProps) {
  const { isDark, themeColors } = useAppTheme();
  const [sort, setSort] = useState<CatalogSort>('default');
  const dockClearance = useBottomNavigationClearance(0);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [payment, setPayment] = useState<PaymentMethod>('CASH');
  const [mrpProduct, setMrpProduct] = useState<Product>();
  const [mrpBatches, setMrpBatches] = useState<ProductBatch[]>([]);
  const [customer, setCustomer] = useState<Customer>();
  const [customerPickerOpen, setCustomerPickerOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [creatingProduct, setCreatingProduct] = useState(false);
  const [pettyCashOpen, setPettyCashOpen] = useState(false);
  const [recordingPettyCash, setRecordingPettyCash] = useState(false);
  const [printingReceipt, setPrintingReceipt] = useState(false);
  const [scrapOpen, setScrapOpen] = useState(false);
  const [scrapKinds, setScrapKinds] = useState<ScrapKind[]>([]);
  const [loadingScrapKinds, setLoadingScrapKinds] = useState(false);
  const [scrapExchange, setScrapExchange] = useState<ScrapExchange>();
  const [cartOpen, setCartOpen] = useState(false);
  const [cartPage, setCartPage] = useState<CartPage>('cart');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<ReceiptData>();
  const [receiptPrinters, setReceiptPrinters] = useState<Awaited<ReturnType<typeof printingApi.printers>>>();
  const [receiptPrinterError, setReceiptPrinterError] = useState('');
  const [cashDenominations, setCashDenominations] = useState<Array<{ value: number }>>([]);
  const [heldOrdersOpen, setHeldOrdersOpen] = useState(false);
  const { width, height } = useWindowDimensions();
  const isTablet = width >= 700;
  const isWide = isTablet && width > height;
  // Large landscape screens keep the order beside the catalogue, as the web app does.
  const cartDocked = isWide && width >= 1024;
  const sheetTranslateY = useRef(new Animated.Value(0)).current;
  const cartContentTranslateX = useRef(new Animated.Value(0)).current;
  const cartContentAnimating = useRef(false);
  const scanHandled = useRef(false);
  const { requestCounterDialog, setPageHeader, setFeatureLoading, setFeatureRefresh, setRefreshJob } =
    useAppHeader();
  const auth = useAuthSession();
  const { can } = usePermissions('pos');

  const policy = useMemo(
    () => billingPolicy(auth.session?.organization?.settings),
    [auth.session?.organization?.settings],
  );
  const cart = useBillingCart(policy, customer?.discountPercent || 0);

  const billing = useBillingData(mode.mode);
  const { isEnabled } = useFeatureToggles();
  const heldOrders = useHeldOrders(billing.data?.key);
  const counterRequired = isEnabled('requireOpenCounterForBilling');
  const billingAllowed =
    can('billing.create') && (!counterRequired || !!auth.session?.organization?.activeSession);
  const products = billing.data?.cache.products || [];
  const customers = billing.data?.cache.customers || [];
  const paymentMethods = billing.data?.cache.paymentMethods || [];
  const taxRates = billing.data?.cache.taxRates || [];
  const currencyCode = String(auth.session?.organization?.settings.currency || 'INR');

  const checkoutVisible = checkoutOpen || cartPage === 'checkout';
  const checkoutTenant = auth.session?.tenant.id;
  const checkoutToken = auth.session?.token;
  useEffect(() => {
    if (!checkoutVisible || !checkoutToken || !checkoutTenant) return;
    let active = true;
    setCashDenominations([]);
    void counterSessionApi
      .getDenominations(checkoutToken, String(checkoutTenant), currencyCode)
      .then((rows) => {
        if (active) setCashDenominations(rows);
      })
      .catch(() => {
        if (active) setCashDenominations([]);
      });
    return () => {
      active = false;
    };
  }, [checkoutVisible, checkoutToken, checkoutTenant, currencyCode]);
  const receiptCounter = auth.session?.organization?.activeSession?.counterId;
  useEffect(() => {
    if (!receipt || !receiptCounter) return;
    let active = true;
    setReceiptPrinters(undefined);
    setReceiptPrinterError('');
    void printingApi
      .printers(receiptCounter)
      .then((rows) => {
        if (active) setReceiptPrinters(rows);
      })
      .catch((error) => {
        if (active) {
          setReceiptPrinters([]);
          setReceiptPrinterError(error instanceof Error ? error.message : 'Could not load receipt printers');
        }
      });
    return () => {
      active = false;
    };
  }, [receipt?.id, receiptCounter]);
  const hasBillingData = Boolean(billing.data);
  useEffect(() => {
    if (!hasBillingData || billing.initialLoading) {
      setFeatureLoading({
        id: 'billing-data',
        title: 'Loading billing data…',
        message: 'Reading the local billing data',
      });
    } else {
      setFeatureLoading(undefined);
    }
  }, [billing.initialLoading, hasBillingData, setFeatureLoading]);
  useEffect(() => () => setFeatureLoading(undefined), [setFeatureLoading]);

  useEffect(() => {
    if (!paymentMethods.length || paymentMethods.some((method) => method.code === payment)) return;
    setPayment((paymentMethods.find((method) => method.isQuickAccess) || paymentMethods[0]).code);
  }, [payment, paymentMethods]);

  const selectCustomer = (next?: Customer) => {
    setCustomer(next);
    cart.resetCustomerDiscount();
  };

  const refreshRef = useRef(billing.refresh);
  refreshRef.current = billing.refresh;
  const refreshController = useRef<AbortController | undefined>(undefined);
  const [pullRefreshing, setPullRefreshing] = useState(false);

  useEffect(() => {
    setFeatureRefresh(() => refreshRef.current());
    return () => setFeatureRefresh(undefined);
  }, [setFeatureRefresh]);

  useEffect(
    () => () => {
      refreshController.current?.abort();
      setRefreshJob(undefined);
    },
    [setRefreshJob],
  );

  useEffect(() => {
    cart.clearCart();
    setMrpProduct(undefined);
    setCustomer(undefined);
    setCategory('All');
    setScrapExchange(undefined);
    setScrapKinds([]);
    onOrderCleared?.();
  }, [billing.data?.key]);

  const visibleProducts = useMemo(
    () =>
      products.filter((product) => {
        const query = search.toLowerCase();
        const matchesSearch = [
          product.name,
          product.sku,
          product.barcode,
          product.details?.salt,
          product.details?.manufacturer,
          product.details?.batchNumber,
        ].some((value) => value?.toLowerCase().includes(query));
        const matchesCategory =
          category === 'All' || category === 'Quick picks'
            ? category !== 'Quick picks' || product.quick
            : product.category === category;
        return matchesSearch && matchesCategory;
      }),
    [category, search, products],
  );

  const sortedProducts = useMemo(
    () =>
      sort === 'default'
        ? visibleProducts
        : [...visibleProducts].sort((a, b) => (sort === 'asc' ? a.price - b.price : b.price - a.price)),
    [sort, visibleProducts],
  );
  const categories = [
    'All',
    ...(mode.showQuickPicks ? ['Quick picks'] : []),
    ...new Set(products.map((p) => p.category)),
  ];
  const categoryCounts = Object.fromEntries(
    categories
      .filter((name) => name !== 'Quick picks')
      .map((name) => [
        name,
        name === 'All' ? products.length : products.filter((p) => p.category === name).length,
      ]),
  );
  const cartQuantities = useMemo(() => {
    const quantities = new Map<string, number>();
    cart.items.forEach((item) => quantities.set(item.id, (quantities.get(item.id) ?? 0) + item.quantity));
    return quantities;
  }, [cart.items]);
  const removeOne = (product: Product) => {
    const line = [...cart.items].reverse().find((item) => item.id === product.id);
    if (line) cart.changeQuantity(line.lineId || line.id, -1);
  };
  const cartBarVisible = !isWide && cart.itemCount > 0;

  const closeCart = () => {
    cartContentTranslateX.stopAnimation();
    cartContentAnimating.current = false;
    setCartOpen(false);
    setCartPage('cart');
    sheetTranslateY.setValue(0);
    cartContentTranslateX.setValue(0);
  };

  const replaceCartPage = (page: CartPage) => {
    if (page === cartPage || cartContentAnimating.current) return;
    const direction = page === 'cart' ? -1 : 1;
    cartContentAnimating.current = true;
    Animated.timing(cartContentTranslateX, {
      toValue: -direction * width,
      duration: 150,
      useNativeDriver: useNativeAnimationDriver,
    }).start(() => {
      setCartPage(page);
      cartContentTranslateX.setValue(direction * width);
      requestAnimationFrame(() => {
        Animated.spring(cartContentTranslateX, {
          toValue: 0,
          damping: 22,
          stiffness: 240,
          mass: 0.75,
          useNativeDriver: useNativeAnimationDriver,
        }).start();
        // The new page takes taps while it settles.
        cartContentAnimating.current = false;
      });
    });
  };

  /** Back from an inner page; a checkout with money already taken stays open and says why. */
  const leaveCheckout = useRef<(() => boolean) | null>(null);
  const backToCart = () => {
    if (cartPage === 'checkout' && leaveCheckout.current?.() === false) return false;
    replaceCartPage('cart');
    return true;
  };

  const openCartPage = (page: CartPage, openWideDialog: () => void) => {
    if (isWide) {
      openWideDialog();
      return;
    }
    replaceCartPage(page);
  };

  const closeCartPage = (closeWideDialog: () => void) =>
    isWide ? closeWideDialog() : replaceCartPage('cart');

  const openQuickAdd = () => {
    setQuickAddOpen(true);
  };

  const openScrap = async () => {
    openCartPage('scrap', () => setScrapOpen(true));
    if (!loadingScrapKinds) {
      setLoadingScrapKinds(true);
      try {
        setScrapKinds(await billingApi.loadScrapKinds());
      } catch (error) {
        showSnackbar('Could not load scrap items', error instanceof Error ? error.message : 'Try again.');
      } finally {
        setLoadingScrapKinds(false);
      }
    }
  };

  const createScrapKind = async (input: { name: string; unit: string; rate: number }) => {
    const created = await billingApi.createScrapKind(input);
    setScrapKinds(await billingApi.loadScrapKinds());
    return created;
  };

  const createQuickProduct = async (input: Parameters<typeof inventoryApi.create>[0]) => {
    setCreatingProduct(true);
    try {
      const { record: job } = await inventoryApi.create(input);
      await billing.reload();
      setQuickAddOpen(false);
      const created = job.entityId ? await inventoryApi.findById(job.entityId) : undefined;
      if (created) cart.addItem(created);
      showSnackbar('Product created', `${input.name} was added to this order as an incomplete product.`);
    } catch (error) {
      showSnackbar('Could not create product', error instanceof Error ? error.message : 'Try again.');
    } finally {
      setCreatingProduct(false);
    }
  };

  const cartPagePanResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_event, gesture) =>
          cartPage !== 'cart' && gesture.dx > 12 && gesture.dx > Math.abs(gesture.dy),
        onPanResponderMove: (_event, gesture) => cartContentTranslateX.setValue(Math.max(0, gesture.dx)),
        onPanResponderRelease: (_event, gesture) => {
          if ((gesture.dx > width * 0.25 || gesture.vx > 0.7) && backToCart()) return;
          Animated.spring(cartContentTranslateX, {
            toValue: 0,
            damping: 22,
            stiffness: 240,
            useNativeDriver: useNativeAnimationDriver,
          }).start();
        },
        onPanResponderTerminate: () =>
          Animated.spring(cartContentTranslateX, {
            toValue: 0,
            damping: 22,
            stiffness: 240,
            useNativeDriver: useNativeAnimationDriver,
          }).start(),
      }),
    [cartContentTranslateX, cartPage, width],
  );

  const lowCostNames = belowCostItems(cart.items, cart.orderDiscount).map((item) => item.name);
  const belowCostWarning = lowCostNames.length
    ? `Warning: selling below purchase price for ${lowCostNames.join(', ')}. Discounts are included.`
    : undefined;
  const checkout = () => {
    if (!cart.items.length || submitting) return;
    if (!billingAllowed) {
      requestCounterDialog();
      return;
    }
    if (onBeforeCheckout && !onBeforeCheckout({ cart, customer })) {
      return;
    }
    if ((scrapExchange?.total ?? 0) > cart.total) {
      showSnackbar('Scrap is worth more than the bill', 'Lower it, or buy it on the Scrap page instead.');
      return;
    }
    openCartPage('checkout', () => setCheckoutOpen(true));
  };

  const payable = Math.max(0, Math.round((cart.total - (scrapExchange?.total || 0)) * 100) / 100);
  const getOrderContext = () => buildOrderContext?.({ cart, customer });

  const addStandardProduct = (product: Product) => {
    cart.addItem(product);
  };

  const handleProductSelect = (product: Product) => {
    let selectedProduct = product;
    if (!product.details?.stockBatchId) {
      const priceLevels = product.details?.batches?.some((batch) => batch.mrp != null);
      const batches = billingProductBatches(
        product,
        billing.data?.cache.productBatches ?? [],
        isEnabled('batchExpiry'),
      );
      if (batches.length || priceLevels) {
        const selection = billingBatchSelection(product, batches, cart.items, isEnabled('batchExpiry'));
        if (selection.kind === 'unavailable' || (priceLevels && !batches.length)) {
          showSnackbar(
            'No available stock',
            `${product.name} has no available stock at its configured price levels.`,
          );
          return false;
        }
        if (selection.kind === 'choose') {
          setMrpBatches(selection.batches);
          setMrpProduct(product);
          return false;
        }
        selectedProduct = selection.product;
      }
    }
    if (onSelectProduct) {
      return onSelectProduct(selectedProduct, { cart, addStandardProduct, billing });
    }
    addStandardProduct(selectedProduct);
    return true;
  };

  const holdCurrentOrder = async () => {
    if (!cart.items.length) return;
    logger.info('Holding current order', {
      itemCount: cart.items.length,
      customerId: customer?.id,
    });
    try {
      await heldOrders.hold(cart.items, cart.orderDiscount, customer, getOrderContext(), scrapExchange);
      cart.clearCart();
      setCustomer(undefined);
      setScrapExchange(undefined);
      onOrderCleared?.();
      if (!isWide) closeCart();
      return true;
    } catch (error) {
      logger.error('Could not hold order', {
        error: error instanceof Error ? error.message : String(error),
      });
      showSnackbar('Could not hold order', error instanceof Error ? error.message : 'Try again.');
      return false;
    }
  };

  const holdCheckout = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      if (await holdCurrentOrder()) {
        setCartPage('cart');
        setCheckoutOpen(false);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const completeCheckout = async (checkoutPayment: CheckoutPayment) => {
    if (!cart.items.length || submitting) return;
    setSubmitting(true);
    const items = [...cart.items];
    const totals = {
      subtotal: cart.subtotal,
      discount: cart.discount,
      tax: cart.tax,
      total: cart.total,
      rounding: cart.rounding,
    };
    const orderContext = getOrderContext();
    logger.info('Initiating checkout', {
      itemCount: items.length,
      total: totals.total,
      paymentMethod: checkoutPayment.method,
    });
    try {
      if (!billing.data) throw new Error('Load billing before checkout.');
      const { record: sale } = await billingApi.checkout(
        billing.data.key,
        items,
        { ...checkoutPayment, scrap: scrapExchange },
        policy,
        cart.orderDiscount,
        customer,
        orderContext,
      );
      logger.info('Checkout completed successfully', {
        receiptNumber: sale.receiptNumber,
        saleId: sale.id,
      });
      void triggerBillingOutboxWorker().catch(() => undefined);
      cart.clearCart();
      setCustomer(undefined);
      setScrapExchange(undefined);
      setCartOpen(false);
      setCartPage('cart');
      setCheckoutOpen(false);
      onOrderCleared?.();
      const organization = auth.session?.organization;
      const activeSession = organization?.activeSession;
      const completedReceipt: ReceiptData = {
        id: sale.receiptNumber,
        businessName: organization?.name || auth.session?.tenant.name || 'IndyzAI POS',
        branchName: activeSession?.branchName || 'Branch',
        counterName: activeSession?.counterName || 'Counter',
        createdAt: new Date().toISOString(),
        items,
        totals,
        payment: { ...checkoutPayment, scrap: scrapExchange },
        currencyCode,
        customer,
        orderContext,
      };
      setReceipt(completedReceipt);
      if (activeSession) {
        void printingApi
          .autoQueueReceipt(
            sale.receiptNumber,
            activeSession.counterId,
            activeSession.branchId,
            receiptDocument(completedReceipt),
          )
          .catch((error) =>
            showSnackbar(
              'Sale saved; printing needs attention',
              error instanceof Error ? error.message : 'Check the printer.',
            ),
          );
      }
      await billing
        .reload()
        .catch((error) =>
          showSnackbar(
            'Sale saved; refresh needs attention',
            error instanceof Error ? error.message : 'Reopen billing to refresh local data.',
          ),
        );
    } catch (e) {
      logger.error('Checkout failed', {
        error: e instanceof Error ? e.message : String(e),
      });
      showSnackbar('Sale not saved', e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleScannedCode = (value: string) => {
    if (scanHandled.current) return;
    scanHandled.current = true;
    setScannerOpen(false);
    const product = products.find(
      (item) =>
        item.barcode === value ||
        item.sku?.toLowerCase() === value.toLowerCase() ||
        item.id.toLowerCase() === value.toLowerCase(),
    );
    if (product) {
      setSearch('');
      logger.info('Barcode scanned and product matched', {
        barcode: value,
        productId: product.id,
        productName: product.name,
      });
      const added = handleProductSelect(product);
      if (added) showSnackbar('Added to cart', product.name);
      return;
    }
    logger.warn('Barcode scanned without product match', { barcode: value });
    setSearch(value);
    showSnackbar('Code scanned', `No product matched “${value}”. Showing it in search.`);
  };

  const createCustomer = async (input: { name: string; phone?: string; email?: string }) => {
    if (!billing.data) throw new Error('Billing is not ready.');
    try {
      const { record: created } = await billingApi.createCustomer(billing.data.key, input);
      await billing.reload();
      return created;
    } catch (error) {
      showSnackbar('Could not create customer', error instanceof Error ? error.message : 'Try again.');
      throw error;
    }
  };

  const savePettyCash = async (input: {
    type: 'INCOME' | 'EXPENSE';
    amount: number;
    description?: string;
  }) => {
    const session = auth.session;
    const counter = session?.organization?.activeSession;
    if (!session || !counter) {
      closeCartPage(() => setPettyCashOpen(false));
      requestCounterDialog();
      return;
    }
    setRecordingPettyCash(true);
    logger.info('Recording petty cash', {
      type: input.type,
      amount: input.amount,
    });
    try {
      await counterSessionApi.recordPettyCash(session.token, String(session.tenant.id), {
        ...input,
        counterSessionId: counter.id,
        branchId: counter.branchId,
      });
      logger.info('Petty cash recorded successfully');
      closeCartPage(() => setPettyCashOpen(false));
      await auth.refreshSession();
      showSnackbar(
        'Cash entry recorded',
        `${input.type === 'EXPENSE' ? 'Expense' : 'Income'} of ${formatCurrency(input.amount, currencyCode)} recorded.`,
      );
    } catch (error) {
      logger.error('Recording petty cash failed', {
        error: error instanceof Error ? error.message : String(error),
      });
      showSnackbar('Could not record cash entry', error instanceof Error ? error.message : 'Try again.');
    } finally {
      setRecordingPettyCash(false);
    }
  };

  const resumeHeldOrder = async (order: HeldOrder) => {
    try {
      if (cart.items.length)
        await heldOrders.hold(cart.items, cart.orderDiscount, customer, getOrderContext(), scrapExchange);
      cart.replaceCart(order.items, order.orderDiscount);
      if (order.orderDiscount === customerDiscount(order.items, order.customer?.discountPercent || 0))
        cart.resetCustomerDiscount();
      setCustomer(order.customer);
      setScrapExchange(order.scrapExchange);
      onOrderResumed?.(order);
      await heldOrders.remove(order.id);
      closeCartPage(() => setHeldOrdersOpen(false));
      setCartOpen(true);
    } catch (error) {
      showSnackbar('Could not resume order', error instanceof Error ? error.message : 'Try again.');
    }
  };

  // "New" sets the current order aside (it stays under held orders) and starts an empty one.
  const newSaleRef = useRef<() => void>(() => undefined);
  newSaleRef.current = () => {
    if (!cart.items.length) return;
    void holdCurrentOrder().then((held) => held && showSnackbar('Order held', 'Started a new sale.'));
  };
  useEffect(() => {
    setPageHeader({ title: 'New sale', context: mode.label, onNew: () => newSaleRef.current() });
    return () => setPageHeader((current) => (current?.title === 'New sale' ? undefined : current));
  }, [mode.label, setPageHeader]);

  const pullToRefresh = async () => {
    if (pullRefreshing) return;
    const controller = new AbortController();
    const jobId = `catalog-${Date.now().toString(36)}`;
    refreshController.current = controller;
    setPullRefreshing(true);
    setRefreshJob({
      id: jobId,
      text: 'Refreshing catalog',
      cancel: () => controller.abort(),
    });
    try {
      await billing.refresh(controller.signal);
    } catch (error) {
      if (!controller.signal.aborted) {
        showSnackbar('Billing refresh failed', error instanceof Error ? error.message : 'Try again.');
      }
    } finally {
      if (refreshController.current === controller) {
        refreshController.current = undefined;
        setPullRefreshing(false);
        setRefreshJob(undefined);
      }
    }
  };

  const sheetPanResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_event, gesture) =>
          gesture.dy > 10 && gesture.dy > Math.abs(gesture.dx),
        onPanResponderMove: (_event, gesture) => sheetTranslateY.setValue(Math.max(0, gesture.dy)),
        onPanResponderRelease: (_event, gesture) => {
          if (gesture.dy > 90 || gesture.vy > 1) {
            Animated.timing(sheetTranslateY, {
              toValue: 700,
              duration: 160,
              useNativeDriver: useNativeAnimationDriver,
            }).start(closeCart);
            return;
          }
          Animated.spring(sheetTranslateY, {
            toValue: 0,
            useNativeDriver: useNativeAnimationDriver,
          }).start();
        },
        onPanResponderTerminate: () =>
          Animated.spring(sheetTranslateY, {
            toValue: 0,
            useNativeDriver: useNativeAnimationDriver,
          }).start(),
      }),
    [sheetTranslateY],
  );

  return (
    <View style={[s.root, { backgroundColor: themeColors.background }]}>
      <View style={s.workspace}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          stickyHeaderIndices={[0]}
          contentContainerStyle={s.content}
          alwaysBounceVertical
          refreshControl={
            <RefreshControl
              refreshing={pullRefreshing}
              onRefresh={() => void pullToRefresh()}
              tintColor={themeColors.primary}
              colors={[themeColors.primary]}
              title={pullRefreshing ? 'Refreshing catalog…' : 'Pull down to refresh'}
              titleColor={themeColors.textSecondary}
            />
          }
        >
          <CatalogToolbar
            categories={categories}
            counts={categoryCounts}
            sort={sort}
            onSort={setSort}
            search={search}
            category={category}
            onSearch={setSearch}
            onCategory={setCategory}
            onScan={() => {
              scanHandled.current = false;
              setScannerOpen(true);
            }}
            scanEnabled={isEnabled('enableBarcodeScanning') && mode.scanByDefault}
            onAddProduct={isEnabled('inventory') && can('billing.create') ? openQuickAdd : undefined}
            searchPlaceholder={mode.searchPlaceholder}
            onNewSale={() => newSaleRef.current()}
            heldCount={heldOrders.orders.length}
            onHeldOrders={() => {
              if (isWide) setHeldOrdersOpen(true);
              else {
                setCartOpen(true);
                setCartPage('held-orders');
              }
            }}
          />
          {mode.mode !== 'retail' && <BillingModeBadge config={mode} />}
          {headerSlot}
          <ProductCatalog
            category={category}
            products={sortedProducts}
            quantities={cartQuantities}
            onRemoveOne={removeOne}
            onCustomize={(product) => {
              if (!cartQuantities.get(product.id) && handleProductSelect(product) === false) return;
              setCartOpen(true);
            }}
            extraBottomSpace={cartBarVisible ? 76 : 0}
            onAdd={handleProductSelect}
            defaultTitle={mode.catalogTitle}
            pharmacyMode={pharmacyMode}
            currencyCode={currencyCode}
          />
        </ScrollView>
        {(cartDocked || (isWide && cartOpen)) && (
          <View style={[s.rightCart, { borderLeftColor: themeColors.outline }]}>
            <OrderCart
              items={cart.items}
              subtotal={cart.subtotal}
              discount={cart.discount}
              tax={cart.tax}
              total={cart.total}
              itemCount={cart.itemCount}
              payment={payment}
              onPayment={setPayment}
              paymentMethods={paymentMethods}
              taxRates={taxRates}
              customer={customer}
              onSelectCustomer={
                isEnabled('customers')
                  ? () => openCartPage('customer', () => setCustomerPickerOpen(true))
                  : undefined
              }
              onChange={cart.changeQuantity}
              onItemDiscount={cart.setItemDiscount}
              onItemTaxRate={cart.setItemTaxRate}
              orderDiscount={cart.orderDiscount}
              onOrderDiscount={cart.setOrderDiscount}
              allowItemDiscounts={can('billing.discount')}
              allowOrderDiscounts={can('billing.discount')}
              heldOrderCount={heldOrders.orders.length}
              onShowHeldOrders={() => openCartPage('held-orders', () => setHeldOrdersOpen(true))}
              onHold={async () => {
                await holdCurrentOrder();
              }}
              onPettyCash={
                isEnabled('finance') && can('till.cash')
                  ? () =>
                      billingAllowed
                        ? openCartPage('petty-cash', () => setPettyCashOpen(true))
                        : requestCounterDialog()
                  : undefined
              }
              onClear={() => {
                cart.clearCart();
                setScrapExchange(undefined);
                onOrderCleared?.();
              }}
              onCheckout={checkout}
              counterClosed={!billingAllowed}
              onClose={cartDocked ? undefined : closeCart}
              currencyCode={currencyCode}
              scrapValue={scrapExchange?.total}
              onScrap={isEnabled('scrap') && can('scrap.create') ? () => void openScrap() : undefined}
            />
          </View>
        )}
      </View>
      {isWide && !cartDocked && !cartOpen && (
        <AppPressable onPress={() => setCartOpen(true)} style={s.wideCart}>
          <Text style={s.wideCartIcon}>🛒</Text>
          <Text style={s.wideCartText}>
            {cart.itemCount ? `${cart.itemCount} · ${formatCurrency(payable, currencyCode, 0)}` : 'Cart'}
          </Text>
        </AppPressable>
      )}
      {cartBarVisible && (
        <View
          style={[
            s.cartBar,
            {
              bottom: dockClearance,
              backgroundColor: themeColors.surface,
              borderColor: themeColors.outlineMuted,
            },
          ]}
        >
          <AppPressable
            accessibilityLabel={`Open order: ${cart.itemCount} items`}
            onPress={() => setCartOpen(true)}
            style={[s.cartBarToggle, { backgroundColor: themeColors.surfaceMuted }]}
          >
            <ChevronUp size={20} color={themeColors.textSecondary} />
          </AppPressable>
          <View style={s.cartBarSummary}>
            <Text style={{ color: themeColors.textSecondary, fontSize: 12 }}>
              {cart.itemCount} {cart.itemCount === 1 ? 'item' : 'items'}
            </Text>
            <Text style={[s.cartBarTotal, { color: themeColors.text }]}>
              {formatCurrency(payable, currencyCode, 0)}
            </Text>
          </View>
          <AppPressable
            onPress={() => setCartOpen(true)}
            style={[s.cartBarNext, { backgroundColor: themeColors.primary }]}
          >
            <Text style={[s.cartBarNextText, { color: isDark ? themeColors.background : '#FFFFFF' }]}>
              Next
            </Text>
          </AppPressable>
        </View>
      )}
      <AppBottomSheetShell
        visible={!isWide && cartOpen}
        onClose={() => (cartPage === 'cart' ? closeCart() : backToCart())}
        dragHandlers={sheetPanResponder.panHandlers}
        animatedStyle={{ transform: [{ translateY: sheetTranslateY }] }}
      >
        <OrderCart
          items={cart.items}
          subtotal={cart.subtotal}
          discount={cart.discount}
          tax={cart.tax}
          total={cart.total}
          itemCount={cart.itemCount}
          payment={payment}
          onPayment={setPayment}
          paymentMethods={paymentMethods}
          taxRates={taxRates}
          customer={customer}
          onSelectCustomer={isEnabled('customers') ? () => replaceCartPage('customer') : undefined}
          onChange={cart.changeQuantity}
          onItemDiscount={cart.setItemDiscount}
          onItemTaxRate={cart.setItemTaxRate}
          orderDiscount={cart.orderDiscount}
          onOrderDiscount={cart.setOrderDiscount}
          allowItemDiscounts={can('billing.discount')}
          allowOrderDiscounts={can('billing.discount')}
          heldOrderCount={heldOrders.orders.length}
          onShowHeldOrders={() => replaceCartPage('held-orders')}
          onHold={async () => {
            await holdCurrentOrder();
          }}
          onPettyCash={
            isEnabled('finance') && can('till.cash')
              ? () => (billingAllowed ? replaceCartPage('petty-cash') : requestCounterDialog())
              : undefined
          }
          onClear={() => {
            cart.clearCart();
            setScrapExchange(undefined);
            onOrderCleared?.();
          }}
          onCheckout={checkout}
          counterClosed={!billingAllowed}
          onClose={closeCart}
          currencyCode={currencyCode}
          scrapValue={scrapExchange?.total}
          onScrap={isEnabled('scrap') && can('scrap.create') ? () => void openScrap() : undefined}
          innerContent={
            cartPage === 'cart' ? undefined : (
              <Animated.View
                {...cartPagePanResponder.panHandlers}
                style={[s.cartInnerPage, { transform: [{ translateX: cartContentTranslateX }] }]}
              >
                <CustomerPickerDialog
                  embedded
                  visible={cartPage === 'customer'}
                  customers={customers}
                  selected={customer}
                  onSelect={selectCustomer}
                  onCreate={createCustomer}
                  onClose={() => replaceCartPage('cart')}
                />
                <HeldOrdersDialog
                  embedded
                  visible={cartPage === 'held-orders'}
                  orders={heldOrders.orders}
                  currencyCode={currencyCode}
                  onClose={() => replaceCartPage('cart')}
                  onDelete={(id) => void heldOrders.remove(id)}
                  onResume={(order) => void resumeHeldOrder(order)}
                />
                <PettyCashDialog
                  embedded
                  visible={cartPage === 'petty-cash'}
                  busy={recordingPettyCash}
                  onClose={() => !recordingPettyCash && replaceCartPage('cart')}
                  onSave={savePettyCash}
                />
                <ScrapExchangeDialog
                  embedded
                  visible={cartPage === 'scrap'}
                  kinds={scrapKinds}
                  billTotal={cart.total}
                  onCreateKind={createScrapKind}
                  loading={loadingScrapKinds}
                  value={scrapExchange}
                  currencyCode={currencyCode}
                  onChange={setScrapExchange}
                  onClose={() => replaceCartPage('cart')}
                />
                <CheckoutDialog
                  customerName={customer?.name}
                  customerCredit={customer}
                  canExceedCreditLimit={can('manager.actions')}
                  onSelectCustomer={isEnabled('customers') ? () => replaceCartPage('customer') : undefined}
                  onHold={holdCheckout}
                  denominations={cashDenominations}
                  belowCostWarning={belowCostWarning}
                  embedded
                  leaveRef={leaveCheckout}
                  visible={cartPage === 'checkout'}
                  total={payable}
                  itemCount={cart.itemCount}
                  initialMethod={payment}
                  paymentMethods={paymentMethods}
                  branchId={auth.session?.organization?.activeSession?.branchId}
                  counterId={auth.session?.organization?.activeSession?.counterId}
                  currencyCode={currencyCode}
                  submitting={submitting}
                  onClose={() => !submitting && replaceCartPage('cart')}
                  onConfirm={(checkoutPayment) => void completeCheckout(checkoutPayment)}
                />
              </Animated.View>
            )
          }
          innerTitle={cartPageTitles[cartPage]}
          onInnerBack={backToCart}
        />
      </AppBottomSheetShell>
      <BarcodeScannerModal
        visible={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScan={handleScannedCode}
      />
      <PharmacyBatchDialog
        product={mrpProduct}
        batches={availableProductBatches(mrpBatches, cart.items, isEnabled('batchExpiry'))}
        cartItems={cart.items}
        checkExpiry={isEnabled('batchExpiry')}
        currencyCode={currencyCode}
        onClose={() => setMrpProduct(undefined)}
        onAdd={(product) => {
          handleProductSelect(product);
        }}
      />
      {dialogsSlot?.({ cart, currencyCode, products, billing })}
      <AppBottomSheetShell
        visible={quickAddOpen}
        onClose={() => !creatingProduct && setQuickAddOpen(false)}
        title="Quick add product"
        subtitle="Add the essentials now. Complete this product later from Inventory."
      >
        <AddInventoryItemModal
          inventoryApi={inventoryApi}
          embedded
          quickAdd
          visible={quickAddOpen}
          busy={creatingProduct}
          onClose={() => !creatingProduct && setQuickAddOpen(false)}
          onSave={createQuickProduct}
        />
      </AppBottomSheetShell>
      <PettyCashDialog
        visible={isWide && pettyCashOpen}
        busy={recordingPettyCash}
        onClose={() => !recordingPettyCash && setPettyCashOpen(false)}
        onSave={savePettyCash}
      />
      <CheckoutDialog
        customerName={customer?.name}
        customerCredit={customer}
        canExceedCreditLimit={can('manager.actions')}
        onSelectCustomer={
          isEnabled('customers')
            ? () => {
                setCheckoutOpen(false);
                setCustomerPickerOpen(true);
              }
            : undefined
        }
        onHold={holdCheckout}
        denominations={cashDenominations}
        belowCostWarning={belowCostWarning}
        visible={isWide && checkoutOpen}
        total={payable}
        itemCount={cart.itemCount}
        initialMethod={payment}
        paymentMethods={paymentMethods}
        branchId={auth.session?.organization?.activeSession?.branchId}
        counterId={auth.session?.organization?.activeSession?.counterId}
        currencyCode={currencyCode}
        submitting={submitting}
        onClose={() => !submitting && setCheckoutOpen(false)}
        onConfirm={(checkoutPayment) => void completeCheckout(checkoutPayment)}
      />
      <ScrapExchangeDialog
        visible={isWide && scrapOpen}
        kinds={scrapKinds}
        billTotal={cart.total}
        onCreateKind={createScrapKind}
        loading={loadingScrapKinds}
        value={scrapExchange}
        currencyCode={currencyCode}
        onChange={setScrapExchange}
        onClose={() => setScrapOpen(false)}
      />
      <ReceiptDialog
        receipt={receipt}
        printers={receiptPrinters}
        printerError={receiptPrinterError}
        printing={printingReceipt}
        onPrint={
          receipt && auth.session?.organization?.activeSession
            ? async (printerId) => {
                const session = auth.session!.organization!.activeSession!;
                setPrintingReceipt(true);
                try {
                  const job = await printingApi.queueReceipt(
                    receipt.id,
                    session.counterId,
                    session.branchId,
                    receiptDocument(receipt),
                    printerId,
                  );
                  showSnackbar(
                    job.status === 'SENT'
                      ? 'Sent to printer'
                      : job.status === 'COMPLETED'
                        ? 'Printed'
                        : job.status === 'SUBMITTED'
                          ? 'Print queued'
                          : 'Print saved for retry',
                    `${job.printerName} · job ${job.serverId || job.id}${job.error ? `\n${job.error}` : ''}`,
                  );
                } catch (error) {
                  showSnackbar(
                    'Could not print receipt',
                    error instanceof Error ? error.message : 'Try again.',
                  );
                } finally {
                  setPrintingReceipt(false);
                }
              }
            : undefined
        }
        onClose={() => setReceipt(undefined)}
      />
      <CustomerPickerDialog
        visible={isWide && customerPickerOpen}
        customers={customers}
        selected={customer}
        onSelect={selectCustomer}
        onCreate={createCustomer}
        onClose={() => setCustomerPickerOpen(false)}
      />
      <HeldOrdersDialog
        visible={isWide && heldOrdersOpen}
        orders={heldOrders.orders}
        currencyCode={currencyCode}
        onClose={() => setHeldOrdersOpen(false)}
        onDelete={(id) => void heldOrders.remove(id)}
        onResume={(order) => void resumeHeldOrder(order)}
      />
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  workspace: { flex: 1, flexDirection: 'row' },
  rightCart: {
    width: 390,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderLeftColor: '#C3C6CF',
  },
  content: { flexGrow: 1 },
  cartBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    elevation: 8,
  },
  cartBarToggle: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  cartBarSummary: { flex: 1 },
  cartBarTotal: { fontSize: 22, fontWeight: '800' },
  cartBarNext: {
    minWidth: 130,
    height: 50,
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cartBarNextText: { fontSize: 16, fontWeight: '700' },
  wideCart: {
    position: 'absolute',
    right: 28,
    bottom: 28,
    height: 58,
    minWidth: 62,
    paddingHorizontal: 18,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#1B6EF3',
    elevation: 8,
  },
  wideCartIcon: { fontSize: 20 },
  wideCartText: { color: '#FFFFFF', fontSize: 14, fontWeight: '900' },
  modal: { flex: 1, justifyContent: 'flex-end' },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(24, 29, 55, 0.34)',
  },
  sheet: {
    height: '75%',
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
  tabletSheet: {
    width: '86%',
    maxWidth: 720,
    height: '68%',
    alignSelf: 'center',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
  },
  dragArea: { height: 32, alignItems: 'center', justifyContent: 'center' },
  cartInnerPage: { flex: 1, minHeight: 0 },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#CDD1DE',
    alignSelf: 'center',
  },
});
