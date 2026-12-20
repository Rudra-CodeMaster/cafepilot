import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChefHat,
  Clock,
  Lock,
  Receipt,
  Search,
  Sparkles,
  Utensils,
  X,
} from 'lucide-react';
import Navbar from './components/Navbar';
import MenuPage from './pages/MenuPage';
import AdminPage from './pages/AdminPage';
import CartDrawer from './components/CartDrawer';
import { MENU_ITEMS as initialMenuItems } from './data/menuData';
import type { CartItem, MenuItem, Order, OrderStatus } from './types/menu';
import { SplashScreen } from './components/SplashScreen';
import { FlyToCart, type FlyTrigger } from './components/FlyToCart';
import {
  apiAddMenuItem,
  apiDeleteMenuItem,
  apiFetchOrders,
  apiPlaceOrder,
  apiSendServiceAlert,
  apiToggleMenuStock,
  apiTrackOrders,
  apiUpdateMenuItem,
  apiUpdateOrderStatus,
  fetchMenu,
  formatTimeIST,
  isManagerLoggedIn,
  loginManager,
  logoutManager,
} from './lib/api';

const DEFAULT_QR_TOKEN = '48ff225c-9d5d-430f-bfa5-a721afda4adc';

const ORDER_STEPS: {
  status: OrderStatus;
  label: string;
  hint: string;
}[] = [
  {
    status: 'Pending',
    label: 'Order Received',
    hint: 'Manager is verifying your order',
  },
  {
    status: 'Preparing',
    label: 'In Kitchen',
    hint: 'Chef is freshly preparing your items',
  },
  {
    status: 'Ready',
    label: 'Ready to Serve',
    hint: 'On its way to your table',
  },
  {
    status: 'Served',
    label: 'Served',
    hint: 'Enjoy your meal at CafePilot!',
  },
];

export default function App() {
  const [isAdminRoute, setIsAdminRoute] = useState(
    () => window.location.hash === '#admin'
  );
  const [isAdminUnlocked, setIsAdminUnlocked] = useState(() => isManagerLoggedIn());
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const [menuItems, setMenuItems] = useState<MenuItem[]>(initialMenuItems);
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isTrackerOpen, setIsTrackerOpen] = useState(false);
  const [tokenSearch, setTokenSearch] = useState('');
  const [searchedOrders, setSearchedOrders] = useState<Order[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [myOrderIds, setMyOrderIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('cafepilot_my_order_ids');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [latestOrder, setLatestOrder] = useState<Order | null>(null);
  const [flyTrigger, setFlyTrigger] = useState<FlyTrigger | null>(null);

  useEffect(() => {
    const loadMenu = () => {
      fetchMenu()
        .then((items) => {
          if (items.length > 0) setMenuItems(items);
        })
        .catch(() => {});
    };

    loadMenu();
    const interval = setInterval(loadMenu, 3000);
    return () => clearInterval(interval);
  }, []);

  // Manager polling
  useEffect(() => {
    if (!isAdminUnlocked) return;

    const loadOrders = () => {
      apiFetchOrders()
        .then((data) => setOrders(data))
        .catch(() => {});
    };

    loadOrders();
    const interval = setInterval(loadOrders, 3000);
    return () => clearInterval(interval);
  }, [isAdminUnlocked]);

  // Customer polling (no login required)
  useEffect(() => {
    if (isAdminUnlocked || myOrderIds.length === 0) return;

    const trackMine = () => {
      apiTrackOrders(myOrderIds)
        .then((data) => setOrders(data))
        .catch(() => {});
    };

    trackMine();
    const interval = setInterval(trackMine, 3000);
    return () => clearInterval(interval);
  }, [isAdminUnlocked, myOrderIds]);

  // Live random 3-digit token search from any phone
  useEffect(() => {
    const clean = tokenSearch.replace('#', '').trim();
    if (!clean) {
      setSearchedOrders([]);
      return;
    }
    const timer = setTimeout(() => {
      apiTrackOrders([], clean)
        .then((data) => setSearchedOrders(data))
        .catch(() => setSearchedOrders([]));
    }, 300);
    return () => clearTimeout(timer);
  }, [tokenSearch]);

  useEffect(() => {
    const handleHashChange = () => {
      setIsAdminRoute(window.location.hash === '#admin');
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const totalItems = cartItems.reduce((sum, item) => sum + item.quantity, 0);
  const myActiveOrdersCount = orders.filter(
    (o) => myOrderIds.includes(o.id) && o.status !== 'Served'
  ).length;

  const trackedOrders = tokenSearch.trim()
    ? searchedOrders
    : orders.filter((o) => myOrderIds.includes(o.id));

  const handleAddToCart = (item: MenuItem) => {
    setFlyTrigger({ id: Date.now() + Math.random(), name: item.name });
    setCartItems((prev) => {
      const existing = prev.find((i) => i.id === item.id);
      if (existing) {
        return prev.map((i) =>
          i.id === item.id ? { ...i, quantity: i.quantity + 1 } : i
        );
      }
      return [...prev, { ...item, quantity: 1 }];
    });
  };

  const handleUpdateQuantity = (id: string, delta: number) => {
    setCartItems((prev) =>
      prev
        .map((item) =>
          item.id === id ? { ...item, quantity: item.quantity + delta } : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const handleRemoveItem = (id: string) => {
    setCartItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handlePlaceOrder = async (
    customerName: string,
    tableNumber: string,
    cookingNote: string = ''
  ) => {
    const params = new URLSearchParams(window.location.search);
    const qrToken = params.get('qr') || DEFAULT_QR_TOKEN;

    const subtotal = cartItems.reduce(
      (sum, item) => sum + item.price * item.quantity,
      0
    );
    const gst = Math.round(subtotal * 0.05);
    const total = subtotal + gst;

    try {
      const res = await apiPlaceOrder(qrToken, cartItems, customerName, cookingNote);
      const newOrder: Order = {
        id: String(res.order_id),
        tokenNumber: `#CP-${100 + Number(res.order_id)}`,
        trackingToken: res.tracking_token
          ? `#${res.tracking_token}`
          : `#${100 + Number(res.order_id)}`,
        customerName,
        tableNumber,
        cookingNote: res.cooking_note || cookingNote,
        items: cartItems,
        subtotal,
        gst,
        total,
        status: 'Pending',
        createdAt: formatTimeIST(res.created_at || new Date().toISOString()),
      };

      setOrders((prev) => [newOrder, ...prev]);
      setMyOrderIds((prev) => {
        const updated = [newOrder.id, ...prev];
        localStorage.setItem('cafepilot_my_order_ids', JSON.stringify(updated));
        return updated;
      });
      setCartItems([]);
      setIsCartOpen(false);
      setLatestOrder(newOrder);
    } catch (err: any) {
      alert(err.message || 'Could not place order. Make sure the backend is running.');
    }
  };

  const handleServiceAlert = async (alertType: 'waiter' | 'bill') => {
    const params = new URLSearchParams(window.location.search);
    const qrToken = params.get('qr') || DEFAULT_QR_TOKEN;
    await apiSendServiceAlert(qrToken, alertType);
  };

  const handleUpdateOrderStatus = async (orderId: string, status: OrderStatus) => {
    try {
      await apiUpdateOrderStatus(orderId, status);
      setOrders((prev) =>
        prev.map((order) =>
          order.id === orderId ? { ...order, status } : order
        )
      );
    } catch (err: any) {
      alert(err.message || 'Failed to update order status');
    }
  };

  const handleToggleStock = async (itemId: string) => {
    const target = menuItems.find((i) => i.id === itemId);
    if (!target) return;
    try {
      await apiToggleMenuStock(itemId, !target.inStock);
      setMenuItems((prev) =>
        prev.map((item) =>
          item.id === itemId ? { ...item, inStock: !item.inStock } : item
        )
      );
    } catch (err: any) {
      alert(err.message || 'Failed to update stock status');
    }
  };

  const handleAddMenuItem = async (newItem: Omit<MenuItem, 'id'>) => {
    try {
      const created = await apiAddMenuItem(newItem);
      const itemWithId: MenuItem = {
        ...newItem,
        id: String(created.id),
      };
      setMenuItems((prev) => [itemWithId, ...prev]);
    } catch (err: any) {
      alert(err.message || 'Failed to add menu item');
    }
  };

  const handleUpdateMenuItem = async (updatedItem: MenuItem) => {
    try {
      await apiUpdateMenuItem(updatedItem);
      setMenuItems((prev) =>
        prev.map((item) => (item.id === updatedItem.id ? updatedItem : item))
      );
    } catch (err: any) {
      alert(err.message || 'Failed to update menu item');
    }
  };

  const handleDeleteMenuItem = async (itemId: string) => {
    try {
      await apiDeleteMenuItem(itemId);
      setMenuItems((prev) => prev.filter((item) => item.id !== itemId));
    } catch (err: any) {
      alert(err.message || 'Failed to delete menu item');
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setIsLoggingIn(true);
    try {
      await loginManager(emailInput.trim(), passwordInput);
      setIsAdminUnlocked(true);
      setEmailInput('');
      setPasswordInput('');
    } catch (err: any) {
      setAuthError(err.message || 'Invalid email or password');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleExitAdmin = () => {
    window.location.hash = '';
    setIsAdminRoute(false);
    logoutManager();
    setIsAdminUnlocked(false);
  };

  return (
    <div className="min-h-screen bg-stone-50">
      <SplashScreen />
      <FlyToCart trigger={flyTrigger} />
      <Navbar
        cartCount={totalItems}
        activeOrdersCount={myActiveOrdersCount}
        isAdminView={isAdminRoute}
        onCartClick={() => setIsCartOpen(true)}
        onTrackClick={() => setIsTrackerOpen(true)}
        onExitAdmin={handleExitAdmin}
        onServiceAlert={handleServiceAlert}
      />

      {isAdminRoute ? (
        isAdminUnlocked ? (
          <AdminPage
            orders={orders}
            menuItems={menuItems}
            onUpdateOrderStatus={handleUpdateOrderStatus}
            onToggleStock={handleToggleStock}
            onAddMenuItem={handleAddMenuItem}
            onUpdateMenuItem={handleUpdateMenuItem}
            onDeleteMenuItem={handleDeleteMenuItem}
          />
        ) : (
          <main className="mx-auto flex min-h-[75vh] max-w-sm items-center justify-center px-4">
            <form
              onSubmit={handleLoginSubmit}
              className="w-full rounded-3xl border border-stone-200 bg-white p-7 text-center shadow-sm"
            >
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-800">
                <Lock className="h-6 w-6" />
              </div>
              <h1 className="mt-4 text-xl font-bold text-stone-900">
                Manager Login
              </h1>
              <p className="mt-1 text-xs text-stone-500">
                Sign in with your CafePilot manager account.
              </p>

              <input
                type="email"
                required
                autoFocus
                value={emailInput}
                onChange={(e) => {
                  setEmailInput(e.target.value);
                  setAuthError('');
                }}
                placeholder="Manager email"
                className="mt-5 w-full rounded-xl border border-stone-300 bg-stone-50 px-3.5 py-2.5 text-sm text-stone-900 outline-none focus:border-amber-700 focus:ring-2 focus:ring-amber-700/20"
              />

              <input
                type="password"
                required
                value={passwordInput}
                onChange={(e) => {
                  setPasswordInput(e.target.value);
                  setAuthError('');
                }}
                placeholder="Password"
                className="mt-3 w-full rounded-xl border border-stone-300 bg-stone-50 px-3.5 py-2.5 text-sm text-stone-900 outline-none focus:border-amber-700 focus:ring-2 focus:ring-amber-700/20"
              />

              {authError && (
                <p className="mt-2 text-xs font-semibold text-red-600">
                  {authError}
                </p>
              )}

              <button
                type="submit"
                disabled={isLoggingIn}
                className="mt-5 w-full rounded-xl bg-stone-900 py-3 text-sm font-semibold text-white transition hover:bg-stone-800 disabled:opacity-60 cursor-pointer"
              >
                {isLoggingIn ? 'Signing in...' : 'Sign In'}
              </button>
            </form>
          </main>
        )
      ) : (
        <>
          <MenuPage items={menuItems} onAddToCart={handleAddToCart} />

          <CartDrawer
            isOpen={isCartOpen}
            items={cartItems}
            onClose={() => setIsCartOpen(false)}
            onUpdateQuantity={handleUpdateQuantity}
            onRemoveItem={handleRemoveItem}
            onPlaceOrder={handlePlaceOrder}
          />
        </>
      )}

      {isTrackerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => setIsTrackerOpen(false)}
            className="fixed inset-0 bg-stone-900/60 backdrop-blur-xs"
          />

          <div className="relative z-10 flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-stone-200 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-stone-900">
                  Track Your Order
                </h2>
                <p className="text-xs text-stone-500">
                  Enter your 3-digit PIN token to track live status
                </p>
              </div>
              <button
                onClick={() => setIsTrackerOpen(false)}
                className="rounded-full p-1.5 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="border-b border-stone-100 bg-stone-50 px-6 py-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                <input
                  type="text"
                  value={tokenSearch}
                  onChange={(e) => setTokenSearch(e.target.value)}
                  placeholder="Enter 3-digit PIN (e.g. 482)..."
                  className="w-full rounded-xl border border-stone-200 bg-white py-2 pl-9 pr-3 text-xs text-stone-900 outline-none focus:border-amber-700"
                />
              </div>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-6">
              {trackedOrders.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-stone-300 py-12 text-center">
                  <Utensils className="mx-auto h-7 w-7 text-stone-400" />
                  <p className="mt-2 text-sm font-semibold text-stone-700">
                    {tokenSearch.trim()
                      ? 'No order matched that 3-digit PIN'
                      : 'No orders placed from this device yet'}
                  </p>
                  <p className="mt-1 text-xs text-stone-500">
                    {tokenSearch.trim()
                      ? 'Double-check the 3-digit PIN shown on your confirmation receipt.'
                      : 'Place an order from the menu to track it live here.'}
                  </p>
                </div>
              ) : (
                trackedOrders.map((order) => {
                  const currentStepIndex = ORDER_STEPS.findIndex(
                    (s) => s.status === order.status
                  );

                  return (
                    <div
                      key={order.id}
                      className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs"
                    >
                      <div className="flex items-start justify-between">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-base font-extrabold text-amber-800">
                              PIN {order.trackingToken}
                            </span>
                            <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-[11px] font-semibold text-stone-700">
                              {order.tableNumber}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-stone-500">
                            {order.customerName} • {order.createdAt}
                          </p>
                        </div>

                        <span className="text-sm font-bold text-stone-900">
                          ₹{order.total}
                        </span>
                      </div>

                      <div className="mt-4 space-y-2.5 border-t border-stone-100 pt-3">
                        {ORDER_STEPS.map((step, index) => {
                          const isCompleted = index <= currentStepIndex;
                          const isCurrent = index === currentStepIndex;

                          return (
                            <div
                              key={step.status}
                              className="flex items-start gap-2.5"
                            >
                              <div
                                className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                                  isCompleted
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-stone-200 text-stone-500'
                                }`}
                              >
                                {isCompleted ? '✓' : index + 1}
                              </div>
                              <div className="min-w-0 flex-1">
                                <p
                                  className={`text-xs font-bold ${
                                    isCurrent
                                      ? 'text-emerald-700'
                                      : isCompleted
                                        ? 'text-stone-900'
                                        : 'text-stone-400'
                                  }`}
                                >
                                  {step.label}
                                  {isCurrent && (
                                    <span className="ml-1.5 inline-flex items-center gap-0.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                                      <ChefHat className="h-3 w-3" />
                                      Current
                                    </span>
                                  )}
                                </p>
                                {isCurrent && (
                                  <p className="text-[11px] text-stone-500">
                                    {step.hint}
                                  </p>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div className="mt-3 rounded-xl bg-stone-50 px-3 py-2 text-xs text-stone-600">
                        {order.items
                          .map((i) => `${i.quantity}x ${i.name}`)
                          .join(', ')}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {latestOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => setLatestOrder(null)}
            className="fixed inset-0 bg-stone-900/60 backdrop-blur-xs"
          />

          <div className="relative z-10 w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl">
            <div className="bg-emerald-700 px-6 py-5 text-white">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="h-6 w-6 shrink-0" />
                  <div>
                    <h2 className="text-lg font-bold">Order Confirmed!</h2>
                    <p className="text-xs text-emerald-100">
                      Your order has been sent to the manager.
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setLatestOrder(null)}
                  className="rounded-full p-1 text-emerald-100 transition hover:bg-emerald-600 hover:text-white cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="p-6 space-y-4">
              <div className="flex items-center justify-between rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-amber-800">
                    Tracking PIN
                  </p>
                  <p className="text-2xl font-extrabold text-amber-900">
                    {latestOrder.trackingToken}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs font-medium text-stone-500">
                    {latestOrder.tableNumber}
                  </p>
                  <p className="text-sm font-bold text-stone-900">
                    {latestOrder.customerName}
                  </p>
                  <p className="mt-0.5 flex items-center justify-end gap-1 text-xs text-stone-500">
                    <Clock className="h-3 w-3" />
                    {latestOrder.createdAt}
                  </p>
                </div>
              </div>

              <div>
                <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-stone-500">
                  <Receipt className="h-3.5 w-3.5" />
                  Items Ordered
                </div>
                <ul className="max-h-40 space-y-2 overflow-y-auto pr-1 text-sm">
                  {latestOrder.items.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between text-stone-700"
                    >
                      <span>
                        <span className="font-semibold text-stone-900">
                          {item.quantity}x
                        </span>{' '}
                        {item.name}
                      </span>
                      <span className="font-medium text-stone-900">
                        ₹{item.price * item.quantity}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="border-t border-stone-200 pt-3 space-y-1 text-sm">
                <div className="flex justify-between text-stone-500">
                  <span>Subtotal</span>
                  <span>₹{latestOrder.subtotal}</span>
                </div>
                <div className="flex justify-between text-stone-500">
                  <span>GST (5%)</span>
                  <span>₹{latestOrder.gst}</span>
                </div>
                <div className="flex justify-between pt-1 text-base font-bold text-stone-900">
                  <span>Total Paid / Payable</span>
                  <span>₹{latestOrder.total}</span>
                </div>
              </div>

              <div className="flex gap-2.5">
                <button
                  onClick={() => {
                    setLatestOrder(null);
                    setIsTrackerOpen(true);
                  }}
                  className="flex-1 flex items-center justify-center gap-1.5 rounded-xl bg-amber-700 py-3 text-xs font-bold text-white transition hover:bg-amber-800 cursor-pointer"
                >
                  <Sparkles className="h-4 w-4" />
                  Track Live Status
                </button>
                <button
                  onClick={() => setLatestOrder(null)}
                  className="flex-1 rounded-xl border border-stone-200 py-3 text-xs font-bold text-stone-700 transition hover:bg-stone-100 cursor-pointer"
                >
                  Back to Menu
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}