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

const ORDERS_STORAGE_KEY = 'cafepilot_orders';
const MENU_STORAGE_KEY = 'cafepilot_menu_v2';
const MANAGER_PIN = '1020';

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
  const [isAdminUnlocked, setIsAdminUnlocked] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState(false);

  const [menuItems, setMenuItems] = useState<MenuItem[]>(() => {
    try {
      const saved = localStorage.getItem(MENU_STORAGE_KEY);
      return saved ? JSON.parse(saved) : initialMenuItems;
    } catch {
      return initialMenuItems;
    }
  });

  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isTrackerOpen, setIsTrackerOpen] = useState(false);
  const [tokenSearch, setTokenSearch] = useState('');

  const [orders, setOrders] = useState<Order[]>(() => {
    try {
      const saved = localStorage.getItem(ORDERS_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [latestOrder, setLatestOrder] = useState<Order | null>(null);
  const [flyTrigger, setFlyTrigger] = useState<FlyTrigger | null>(null);

  // Listen for #admin hash changes in URL
  useEffect(() => {
    const handleHashChange = () => {
      const isAdmin = window.location.hash === '#admin';
      setIsAdminRoute(isAdmin);
      if (!isAdmin) {
        setIsAdminUnlocked(false);
        setPinInput('');
        setPinError(false);
      }
    };

    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  // Sync live updates across tabs (Manager tab <-> Customer tab)
  useEffect(() => {
    const handleStorageSync = (e: StorageEvent) => {
      if (e.key === ORDERS_STORAGE_KEY && e.newValue) {
        try {
          setOrders(JSON.parse(e.newValue));
        } catch {
          // ignore malformed storage
        }
      }
      if (e.key === MENU_STORAGE_KEY && e.newValue) {
        try {
          setMenuItems(JSON.parse(e.newValue));
        } catch {
          // ignore malformed storage
        }
      }
    };

    window.addEventListener('storage', handleStorageSync);
    return () => window.removeEventListener('storage', handleStorageSync);
  }, []);

  useEffect(() => {
    localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(orders));
  }, [orders]);

  useEffect(() => {
    localStorage.setItem(MENU_STORAGE_KEY, JSON.stringify(menuItems));
  }, [menuItems]);

  const totalItems = cartItems.reduce((sum, item) => sum + item.quantity, 0);
  const activeOrdersCount = orders.filter((o) => o.status !== 'Served').length;

  const trackedOrders = tokenSearch.trim()
    ? orders.filter(
        (o) =>
          o.tokenNumber
            .toLowerCase()
            .includes(tokenSearch.trim().toLowerCase()) ||
          o.customerName
            .toLowerCase()
            .includes(tokenSearch.trim().toLowerCase())
      )
    : orders;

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

  const handlePlaceOrder = (customerName: string, tableNumber: string) => {
    const subtotal = cartItems.reduce(
      (sum, item) => sum + item.price * item.quantity,
      0
    );
    const gst = Math.round(subtotal * 0.05);
    const total = subtotal + gst;
    const tokenNumber = `#CP-${101 + orders.length}`;

    const newOrder: Order = {
      id: crypto.randomUUID(),
      tokenNumber,
      customerName,
      tableNumber,
      items: cartItems,
      subtotal,
      gst,
      total,
      status: 'Pending',
      createdAt: new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      }),
    };

    setOrders((prev) => [newOrder, ...prev]);
    setCartItems([]);
    setIsCartOpen(false);
    setLatestOrder(newOrder);
  };

  const handleUpdateOrderStatus = (orderId: string, status: OrderStatus) => {
    setOrders((prev) =>
      prev.map((order) =>
        order.id === orderId ? { ...order, status } : order
      )
    );
  };

  const handleToggleStock = (itemId: string) => {
    setMenuItems((prev) =>
      prev.map((item) =>
        item.id === itemId ? { ...item, inStock: !item.inStock } : item
      )
    );
  };

  const handleAddMenuItem = (newItem: Omit<MenuItem, 'id'>) => {
    const itemWithId: MenuItem = {
      ...newItem,
      id: `item-${Date.now()}`,
    };
    setMenuItems((prev) => [itemWithId, ...prev]);
  };

  const handleUpdateMenuItem = (updatedItem: MenuItem) => {
    setMenuItems((prev) =>
      prev.map((item) => (item.id === updatedItem.id ? updatedItem : item))
    );
  };

  const handleDeleteMenuItem = (itemId: string) => {
    setMenuItems((prev) => prev.filter((item) => item.id !== itemId));
  };

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pinInput === MANAGER_PIN) {
      setIsAdminUnlocked(true);
      setPinError(false);
    } else {
      setPinError(true);
      setPinInput('');
    }
  };

  const handleExitAdmin = () => {
    window.location.hash = '';
    setIsAdminRoute(false);
    setIsAdminUnlocked(false);
  };

  return (
    <div className="min-h-screen bg-stone-50">
      <SplashScreen />
      <FlyToCart trigger={flyTrigger} />
      <Navbar
        cartCount={totalItems}
        activeOrdersCount={activeOrdersCount}
        isAdminView={isAdminRoute}
        onCartClick={() => setIsCartOpen(true)}
        onTrackClick={() => setIsTrackerOpen(true)}
        onExitAdmin={handleExitAdmin}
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
              onSubmit={handlePinSubmit}
              className="w-full rounded-3xl border border-stone-200 bg-white p-7 text-center shadow-sm"
            >
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-800">
                <Lock className="h-6 w-6" />
              </div>
              <h1 className="mt-4 text-xl font-bold text-stone-900">
                Manager Access
              </h1>
              <p className="mt-1 text-xs text-stone-500">
                Enter 4-digit PIN to open the kitchen &amp; order dashboard.
              </p>

              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                autoFocus
                value={pinInput}
                onChange={(e) => {
                  setPinInput(e.target.value);
                  setPinError(false);
                }}
                placeholder="••••"
                className="mt-5 w-full rounded-xl border border-stone-300 bg-stone-50 py-3 text-center text-2xl font-bold tracking-[0.5em] text-stone-900 outline-none focus:border-amber-700 focus:ring-2 focus:ring-amber-700/20"
              />

              {pinError && (
                <p className="mt-2 text-xs font-semibold text-red-600">
                  Incorrect PIN. Try again.
                </p>
              )}

              <button
                type="submit"
                className="mt-5 w-full rounded-xl bg-stone-900 py-3 text-sm font-semibold text-white transition hover:bg-stone-800 cursor-pointer"
              >
                Unlock Panel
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

      {/* CUSTOMER LIVE ORDER TRACKER MODAL */}
      {isTrackerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => setIsTrackerOpen(false)}
            className="fixed inset-0 bg-stone-900/60 backdrop-blur-xs"
          />

          <div className="relative z-10 flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-stone-200 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-stone-900">
                  Track Your Order
                </h2>
                <p className="text-xs text-stone-500">
                  Live kitchen &amp; serving status for your table
                </p>
              </div>
              <button
                onClick={() => setIsTrackerOpen(false)}
                className="rounded-full p-1.5 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Search by Token or Name */}
            <div className="border-b border-stone-100 bg-stone-50 px-6 py-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                <input
                  type="text"
                  value={tokenSearch}
                  onChange={(e) => setTokenSearch(e.target.value)}
                  placeholder="Search token (e.g. #CP-101) or name..."
                  className="w-full rounded-xl border border-stone-200 bg-white py-2 pl-9 pr-3 text-xs text-stone-900 outline-none focus:border-amber-700"
                />
              </div>
            </div>

            {/* Tracked Orders List */}
            <div className="flex-1 space-y-4 overflow-y-auto p-6">
              {trackedOrders.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-stone-300 py-12 text-center">
                  <Utensils className="mx-auto h-7 w-7 text-stone-400" />
                  <p className="mt-2 text-sm font-semibold text-stone-700">
                    No active orders found
                  </p>
                  <p className="mt-1 text-xs text-stone-500">
                    Place an order from the menu to track it live here.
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
                      {/* Top Row */}
                      <div className="flex items-start justify-between">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-base font-extrabold text-amber-800">
                              {order.tokenNumber}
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

                      {/* 4-Step Live Status Stepper */}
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

                      {/* Ordered Items Summary */}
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

      {/* Order Confirmation Receipt Modal */}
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
                    Order Token
                  </p>
                  <p className="text-2xl font-extrabold text-amber-900">
                    {latestOrder.tokenNumber}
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