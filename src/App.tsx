import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChefHat,
  Clock,
  Receipt,
  Search,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import Navbar from './components/Navbar';
import MenuCard from './components/MenuCard';
import CartDrawer from './components/CartDrawer';
import { SplashScreen } from './components/SplashScreen';
import { FlyToCart, type FlyTrigger } from './components/FlyToCart';
import AdminPage from './pages/AdminPage';
import {
  DEFAULT_CAFE_ID,
  apiAddMenuItem,
  apiDeleteMenuItem,
  apiFetchOrders,
  apiPlaceOrder,
  apiSendServiceAlert,
  apiToggleMenuStock,
  apiTrackOrders,
  apiUpdateMenuItem,
  apiUpdateOrderStatus,
  apiValidateQR,
  fetchMenu,
  isManagerLoggedIn,
  loginManager,
  logoutManager,
} from './lib/api';
import type { CartItem, MenuItem, Order, OrderStatus } from './types/menu';

const ORDER_IDS_STORAGE_KEY = 'cafepilot_my_order_ids';

function loadSavedOrderIds(): string[] {
  try {
    const raw = localStorage.getItem(ORDER_IDS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function saveOrderIds(ids: string[]) {
  const unique = Array.from(new Set(ids.map(String)));
  localStorage.setItem(ORDER_IDS_STORAGE_KEY, JSON.stringify(unique));
}

const STATUS_BADGE_MAP: Record<OrderStatus, string> = {
  Pending: 'bg-amber-100 text-amber-900 border-amber-300',
  Preparing: 'bg-blue-100 text-blue-900 border-blue-300',
  Ready: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  Served: 'bg-stone-200 text-stone-700 border-stone-300',
};

const STATUS_STEP_INDEX: Record<OrderStatus, number> = {
  Pending: 0,
  Preparing: 1,
  Ready: 2,
  Served: 3,
};

const STATUS_STEPS: OrderStatus[] = ['Pending', 'Preparing', 'Ready', 'Served'];

export default function App() {
  // View routing via URL hash (#admin)
  const [isAdminView, setIsAdminView] = useState(
    () => window.location.hash === '#admin'
  );
  const [isLoggedIn, setIsLoggedIn] = useState(() => isManagerLoggedIn());

  // Admin login modal state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  // QR / Table state
  const [qrToken] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('qr') || localStorage.getItem('cafepilot_qr_token') || '';
  });
  const [tableNumber, setTableNumber] = useState<number | null>(null);
  const [cafeId, setCafeId] = useState<number>(DEFAULT_CAFE_ID);

  // Menu & Cart state
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [orderSuccessToast, setOrderSuccessToast] = useState('');
  const [flyTrigger, setFlyTrigger] = useState<FlyTrigger | null>(null);

  // Admin Orders state
  const [adminOrders, setAdminOrders] = useState<Order[]>([]);

  // Customer Live Order Tracking state (persisted in localStorage)
  const [myOrderIds, setMyOrderIds] = useState<string[]>(() => loadSavedOrderIds());
  const [trackedOrders, setTrackedOrders] = useState<Order[]>([]);
  const [isTrackModalOpen, setIsTrackModalOpen] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [isCheckingPin, setIsCheckingPin] = useState(false);

  // Hash change listener for #admin
  useEffect(() => {
    const onHashChange = () => {
      setIsAdminView(window.location.hash === '#admin');
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Validate QR token from URL/storage
  useEffect(() => {
    if (!qrToken) return;
    localStorage.setItem('cafepilot_qr_token', qrToken);
    apiValidateQR(qrToken)
      .then((data) => {
        setCafeId(data.cafe_id);
        setTableNumber(data.table_number);
      })
      .catch(() => {
        setTableNumber(null);
      });
  }, [qrToken]);

  // Fetch menu
  const loadMenu = useCallback(async () => {
    try {
      const items = await fetchMenu(cafeId);
      setMenuItems(items);
    } catch (err) {
      console.error('Failed to fetch menu:', err);
    }
  }, [cafeId]);

  useEffect(() => {
    loadMenu();
  }, [loadMenu]);

  // Fetch admin orders when logged in and viewing admin
  useEffect(() => {
    if (!isAdminView || !isLoggedIn) return;

    const loadOrders = () => {
      apiFetchOrders('today')
        .then((data) => setAdminOrders(data))
        .catch(() => {});
    };
    loadOrders();
    const interval = setInterval(loadOrders, 3000);
    return () => clearInterval(interval);
  }, [isAdminView, isLoggedIn]);

  // Register a newly placed order ID into localStorage
  const registerPlacedOrder = useCallback((orderId: string | number) => {
    setMyOrderIds((prev) => {
      const next = Array.from(new Set([String(orderId), ...prev]));
      saveOrderIds(next);
      return next;
    });
  }, []);

  // Auto-poll customer's saved orders every 3 seconds (NO refresh required)
  useEffect(() => {
    if (myOrderIds.length === 0) {
      setTrackedOrders([]);
      return;
    }

    let cancelled = false;

    const syncTrackedOrders = async () => {
      try {
        const fresh = await apiTrackOrders(myOrderIds);
        if (!cancelled) {
          setTrackedOrders(fresh);
        }
      } catch (err) {
        console.error('Live order tracking sync failed:', err);
      }
    };

    syncTrackedOrders();
    const interval = setInterval(syncTrackedOrders, 3000);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [myOrderIds]);

  // PIN Lookup (for another phone if original phone is off)
  const handleTrackByPin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPin = pinInput.replace('#', '').trim();
    if (!cleanPin) return;

    setIsCheckingPin(true);
    setPinError('');
    try {
      const found = await apiTrackOrders([], cleanPin);
      if (found.length === 0) {
        setPinError('No order found for this PIN.');
        return;
      }

      // Persist found order(s) in THIS browser so they auto-update live here too
      const foundIds = found.map((o) => o.id);
      setMyOrderIds((prev) => {
        const next = Array.from(new Set([...foundIds, ...prev]));
        saveOrderIds(next);
        return next;
      });
      setTrackedOrders((prev) => {
        const map = new Map(prev.map((o) => [o.id, o]));
        found.forEach((o) => map.set(o.id, o));
        return Array.from(map.values());
      });
      setPinInput('');
    } catch (err: any) {
      setPinError(err.message || 'Could not look up PIN.');
    } finally {
      setIsCheckingPin(false);
    }
  };

  // Clear tracked orders from this browser
  const handleClearTrackedOrders = () => {
    setMyOrderIds([]);
    setTrackedOrders([]);
    localStorage.removeItem(ORDER_IDS_STORAGE_KEY);
  };

  // Categories derived from menu items
  const categories = useMemo(() => {
    const unique = Array.from(new Set(menuItems.map((i) => i.category)));
    return ['All', ...unique];
  }, [menuItems]);

  const filteredMenu = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return menuItems.filter((item) => {
      const catMatch =
        selectedCategory === 'All' || item.category === selectedCategory;
      const searchMatch =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q);
      return catMatch && searchMatch;
    });
  }, [menuItems, selectedCategory, searchQuery]);

  // Cart handlers
  const handleAddToCart = (item: MenuItem) => {
    setCart((prev) => {
      const existing = prev.find((c) => c.id === item.id);
      if (existing) {
        return prev.map((c) =>
          c.id === item.id ? { ...c, quantity: c.quantity + 1 } : c
        );
      }
      return [...prev, { ...item, quantity: 1 }];
    });

    // Trigger flying coffee cup + jelly bounce + "+1 ✨" pop
    setFlyTrigger({ id: Date.now() + Math.random(), name: item.name });

    // Show instant "Added to cart" toast pop-up
    setOrderSuccessToast(`Added ${item.name} to cart`);
    setTimeout(() => setOrderSuccessToast(''), 2000);
  };

  const handleUpdateQuantity = (id: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => (c.id === id ? { ...c, quantity: c.quantity + delta } : c))
        .filter((c) => c.quantity > 0)
    );
  };

  const handleRemoveItem = (id: string) => {
    setCart((prev) => prev.filter((c) => c.id !== id));
  };

  const handlePlaceOrder = async (customerName: string, _tableLabel: string) => {
    if (!qrToken) {
      alert('Please scan your table QR code first to place an order.');
      return;
    }
    if (cart.length === 0) return;

    const cleanName = customerName.trim() || 'Guest';
    localStorage.setItem('cafepilot_customer_name', cleanName);

    try {
      const res = await apiPlaceOrder(qrToken, cart, cleanName, '');
      registerPlacedOrder(res.order_id);
      setCart([]);
      setIsCartOpen(false);
      setIsTrackModalOpen(true);
      setOrderSuccessToast(
        `Order placed! Your live tracking PIN is #${res.tracking_token}`
      );
      setTimeout(() => setOrderSuccessToast(''), 5000);
    } catch (err: any) {
      alert(err.message || 'Failed to place order');
    }
  };

  // Service alerts (Waiter / Bill)
  const handleServiceAlert = async (alertType: 'waiter' | 'bill') => {
    if (!qrToken) {
      throw new Error('Please scan your table QR code first.');
    }
    await apiSendServiceAlert(qrToken, alertType);
    setOrderSuccessToast(
      alertType === 'bill'
        ? 'Bill requested! Waiter notified.'
        : 'Waiter called! Someone will be right with you.'
    );
    setTimeout(() => setOrderSuccessToast(''), 4000);
  };

  // Admin auth
  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoggingIn(true);
    setLoginError('');
    try {
      await loginManager(loginEmail, loginPassword);
      setIsLoggedIn(true);
      setLoginPassword('');
    } catch (err: any) {
      setLoginError(err.message || 'Invalid credentials');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = () => {
    logoutManager();
    setIsLoggedIn(false);
    window.location.hash = '';
  };

  // Admin CRUD wrappers
  const handleUpdateOrderStatus = async (
    orderId: string,
    status: OrderStatus
  ) => {
    try {
      await apiUpdateOrderStatus(orderId, status);
      setAdminOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, status } : o))
      );
    } catch (err: any) {
      alert(err.message || 'Failed to update status');
    }
  };

  const handleToggleStock = async (itemId: string) => {
    const target = menuItems.find((i) => i.id === itemId);
    if (!target) return;
    try {
      await apiToggleMenuStock(itemId, !target.inStock);
      setMenuItems((prev) =>
        prev.map((i) => (i.id === itemId ? { ...i, inStock: !i.inStock } : i))
      );
    } catch (err: any) {
      alert(err.message || 'Failed to toggle stock');
    }
  };

  const handleAddMenuItem = async (item: Omit<MenuItem, 'id'>) => {
    try {
      await apiAddMenuItem(item);
      await loadMenu();
    } catch (err: any) {
      alert(err.message || 'Failed to add item');
    }
  };

  const handleUpdateMenuItem = async (item: MenuItem) => {
    try {
      await apiUpdateMenuItem(item);
      await loadMenu();
    } catch (err: any) {
      alert(err.message || 'Failed to update item');
    }
  };

  const handleDeleteMenuItem = async (itemId: string) => {
    if (!confirm('Delete this menu item?')) return;
    try {
      await apiDeleteMenuItem(itemId);
      setMenuItems((prev) => prev.filter((i) => i.id !== itemId));
    } catch (err: any) {
      alert(err.message || 'Failed to delete item');
    }
  };

  const cartCount = cart.reduce((sum, c) => sum + c.quantity, 0);
  const cartSubtotal = cart.reduce((sum, c) => sum + c.price * c.quantity, 0);
  const activeTrackedCount = trackedOrders.filter(
    (o) => o.status !== 'Served'
  ).length;

  // Admin route (#admin)
  if (isAdminView) {
    if (!isLoggedIn) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-stone-100 p-4">
          <div className="w-full max-w-sm rounded-3xl border border-stone-200 bg-white p-6 shadow-xl">
            <div className="mb-5 text-center">
              <ChefHat className="mx-auto h-10 w-10 text-amber-700" />
              <h1 className="mt-2 text-xl font-extrabold text-stone-900">
                CafePilot Manager
              </h1>
              <p className="text-xs text-stone-500">
                Sign in to manage orders, menu &amp; sales
              </p>
            </div>
            <form onSubmit={handleLoginSubmit} className="space-y-3">
              <input
                type="email"
                required
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                placeholder="Manager Email"
                className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm outline-none focus:border-amber-700"
              />
              <input
                type="password"
                required
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="Password"
                className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm outline-none focus:border-amber-700"
              />
              {loginError && (
                <p className="text-xs font-semibold text-red-600">{loginError}</p>
              )}
              <button
                type="submit"
                disabled={isLoggingIn}
                className="w-full rounded-xl bg-stone-900 py-2.5 text-sm font-bold text-white transition hover:bg-stone-800 disabled:opacity-50 cursor-pointer"
              >
                {isLoggingIn ? 'Signing in...' : 'Sign In'}
              </button>
              <button
                type="button"
                onClick={() => (window.location.hash = '')}
                className="w-full rounded-xl border border-stone-200 py-2 text-xs font-semibold text-stone-600 hover:bg-stone-50 cursor-pointer"
              >
                Back to Customer Menu
              </button>
            </form>
          </div>
        </div>
      );
    }

    return (
      <div className="min-h-screen bg-[#FAF8F5]">
        <Navbar
          cartCount={0}
          activeOrdersCount={0}
          isAdminView={true}
          onCartClick={() => {}}
          onTrackClick={() => {}}
          onExitAdmin={handleLogout}
        />

        <AdminPage
          orders={adminOrders}
          menuItems={menuItems}
          onUpdateOrderStatus={handleUpdateOrderStatus}
          onToggleStock={handleToggleStock}
          onAddMenuItem={handleAddMenuItem}
          onUpdateMenuItem={handleUpdateMenuItem}
          onDeleteMenuItem={handleDeleteMenuItem}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF8F5]">
      <SplashScreen />
      <FlyToCart trigger={flyTrigger} />

      <Navbar
        cartCount={cartCount}
        activeOrdersCount={activeTrackedCount}
        isAdminView={false}
        onCartClick={() => setIsCartOpen(true)}
        onTrackClick={() => setIsTrackModalOpen(true)}
        onExitAdmin={() => {}}
        onServiceAlert={handleServiceAlert}
      />

      {orderSuccessToast && (
        <div className="fixed left-1/2 top-20 z-50 -translate-x-1/2 rounded-full bg-stone-900 px-5 py-2.5 text-xs font-bold text-white shadow-lg">
          {orderSuccessToast}
        </div>
      )}

      <main className="mx-auto w-full max-w-[1440px] px-4 py-6 pb-24 sm:px-6 lg:px-10">
        {/* Hero */}
        <section className="rounded-3xl bg-stone-900 px-6 py-8 text-white sm:px-10 sm:py-10">
          <span className="inline-block rounded-full bg-amber-500/20 px-3 py-1 text-xs font-semibold text-amber-300">
            Freshly Brewed • Order from Your Table
            {tableNumber ? ` • Table ${tableNumber}` : ''}
          </span>
          <h1 className="mt-3 max-w-2xl text-3xl font-extrabold tracking-tight sm:text-4xl">
            Craft Coffee &amp; Warm Bites, Delivered to Your Table.
          </h1>
          <p className="mt-2 max-w-xl text-sm text-stone-300">
            Skip the queue. Pick your favorites, relax while we brew, and track your order live.
          </p>
        </section>

        {/* Categories & Search */}
        <section className="mt-6 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-2">
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`rounded-full px-4 py-2 text-xs font-bold transition cursor-pointer ${
                  selectedCategory === cat
                    ? 'bg-amber-700 text-white shadow-xs'
                    : 'border border-stone-200 bg-white text-stone-700 hover:border-amber-600'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="relative w-full lg:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search coffee, snacks..."
              className="w-full rounded-full border border-stone-200 bg-white py-2 pl-9 pr-4 text-xs text-stone-900 outline-none focus:border-amber-700"
            />
          </div>
        </section>

        {/* Menu Grid */}
        <section className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {filteredMenu.map((item) => (
            <MenuCard
              key={item.id}
              item={item}
              onAddToCart={handleAddToCart}
            />
          ))}
        </section>
      </main>

      {/* Cart Drawer */}
      <CartDrawer
        isOpen={isCartOpen}
        items={cart}
        onClose={() => setIsCartOpen(false)}
        onUpdateQuantity={handleUpdateQuantity}
        onRemoveItem={handleRemoveItem}
        onPlaceOrder={handlePlaceOrder}
      />

      {/* Live Track Order Modal (Auto-updates + PIN Lookup) */}
      {isTrackModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => setIsTrackModalOpen(false)}
            className="fixed inset-0 bg-stone-900/60 backdrop-blur-xs"
          />

          <div className="relative z-10 flex max-h-[85vh] w-full max-w-lg flex-col rounded-3xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div>
                <h2 className="text-lg font-extrabold text-stone-900">
                  Live Order Tracking
                </h2>
                <p className="text-xs text-stone-500">
                  Auto-updates every 3 seconds. Use your 3-digit PIN on any phone.
                </p>
              </div>
              <button
                onClick={() => setIsTrackModalOpen(false)}
                className="rounded-full p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* PIN Lookup Form */}
            <form onSubmit={handleTrackByPin} className="mt-4 flex gap-2">
              <input
                type="text"
                inputMode="numeric"
                value={pinInput}
                onChange={(e) => {
                  setPinInput(e.target.value);
                  setPinError('');
                }}
                placeholder="Enter 3-digit PIN (e.g. 482)"
                className="flex-1 rounded-xl border border-stone-300 px-3.5 py-2 text-xs font-semibold text-stone-900 outline-none focus:border-amber-700"
              />
              <button
                type="submit"
                disabled={isCheckingPin}
                className="rounded-xl bg-amber-700 px-4 py-2 text-xs font-bold text-white transition hover:bg-amber-800 disabled:opacity-50 cursor-pointer"
              >
                {isCheckingPin ? 'Finding...' : 'Track PIN'}
              </button>
            </form>
            {pinError && (
              <p className="mt-1.5 text-xs font-semibold text-red-600">
                {pinError}
              </p>
            )}

            {/* Tracked Orders List */}
            <div className="mt-4 flex-1 space-y-3 overflow-y-auto pr-1">
              {trackedOrders.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-stone-300 py-10 text-center">
                  <ShoppingBag className="mx-auto h-8 w-8 text-stone-400" />
                  <p className="mt-2 text-sm font-bold text-stone-700">
                    No active orders yet
                  </p>
                  <p className="mt-1 text-xs text-stone-500">
                    Place an order or enter your 3-digit PIN above.
                  </p>
                </div>
              ) : (
                trackedOrders.map((order) => {
                  const stepIdx = STATUS_STEP_INDEX[order.status] ?? 0;
                  return (
                    <div
                      key={order.id}
                      className="rounded-2xl border border-stone-200 bg-stone-50/70 p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="rounded-lg bg-stone-900 px-2 py-0.5 text-xs font-extrabold text-white">
                            {order.tableNumber}
                          </span>
                          <span className="font-mono text-xs font-bold text-amber-800">
                            PIN {order.trackingToken}
                          </span>
                        </div>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${STATUS_BADGE_MAP[order.status]}`}
                        >
                          {order.status}
                        </span>
                      </div>

                      {/* Progress Bar */}
                      <div className="mt-3 grid grid-cols-4 gap-1.5">
                        {STATUS_STEPS.map((st, idx) => (
                          <div key={st} className="text-center">
                            <div
                              className={`h-1.5 rounded-full ${
                                idx <= stepIdx
                                  ? 'bg-emerald-600'
                                  : 'bg-stone-200'
                              }`}
                            />
                            <p
                              className={`mt-1 text-[10px] font-semibold ${
                                idx <= stepIdx
                                  ? 'text-emerald-800'
                                  : 'text-stone-400'
                              }`}
                            >
                              {st}
                            </p>
                          </div>
                        ))}
                      </div>

                      <ul className="mt-3 space-y-1 border-t border-stone-200 pt-2 text-xs text-stone-700">
                        {order.items.map((item) => (
                          <li
                            key={item.id}
                            className="flex items-center justify-between"
                          >
                            <span>
                              <b>{item.quantity}×</b> {item.name}
                            </span>
                            <span>₹{item.price * item.quantity}</span>
                          </li>
                        ))}
                      </ul>

                      <div className="mt-2 flex items-center justify-between border-t border-stone-200 pt-2 text-xs">
                        <span className="flex items-center gap-1 text-stone-500">
                          <Clock className="h-3.5 w-3.5" />
                          {order.createdAt}
                        </span>
                        <span className="font-extrabold text-emerald-700">
                          Total: ₹{order.total}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer actions */}
            <div className="mt-4 flex items-center justify-between gap-2 border-t border-stone-100 pt-3">
              <button
                type="button"
                onClick={() =>
                  handleServiceAlert('bill').catch((e) => alert(e.message))
                }
                className="flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-800 cursor-pointer"
              >
                <Receipt className="h-3.5 w-3.5" />
                Request Bill
              </button>

              {trackedOrders.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearTrackedOrders}
                  className="flex items-center gap-1 rounded-xl border border-stone-200 px-3 py-2 text-xs font-semibold text-stone-500 hover:bg-stone-100 hover:text-red-600 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear List
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Floating Cart Bar (shows whenever cart has items) */}
      {cartCount > 0 && !isCartOpen && (
        <div className="fixed bottom-4 left-1/2 z-40 w-[calc(100%-2rem)] max-w-md -translate-x-1/2">
          <button
            type="button"
            onClick={() => setIsCartOpen(true)}
            className="flex w-full items-center justify-between rounded-2xl bg-stone-900 px-4 py-3 text-white shadow-2xl transition hover:bg-stone-800 active:scale-[0.99] cursor-pointer"
          >
            <div className="flex items-center gap-2.5">
              <span className="flex h-7 min-w-7 items-center justify-center rounded-xl bg-amber-400 px-2 text-xs font-extrabold text-stone-950">
                {cartCount}
              </span>
              <div className="text-left">
                <p className="text-xs font-bold leading-tight">
                  {cartCount === 1 ? '1 item added' : `${cartCount} items added`}
                </p>
                <p className="text-[11px] font-medium text-stone-300">
                  ₹{cartSubtotal} + GST
                </p>
              </div>
            </div>

            <span className="flex items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-1.5 text-xs font-bold text-white">
              <ShoppingBag className="h-3.5 w-3.5" />
              View Cart
            </span>
          </button>
        </div>
      )}
    </div>
  );
}