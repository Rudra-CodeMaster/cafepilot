import { useEffect, useState } from 'react';
import { CheckCircle2, Clock, Lock, Receipt, X } from 'lucide-react';
import Navbar from './components/Navbar';
import MenuPage from './pages/MenuPage';
import AdminPage from './pages/AdminPage';
import CartDrawer from './components/CartDrawer';
import { MENU_ITEMS as initialMenuItems } from './data/menuData';
import type { CartItem, MenuItem, Order, OrderStatus } from './types/menu';

const ORDERS_STORAGE_KEY = 'cafepilot_orders';
const MENU_STORAGE_KEY = 'cafepilot_menu';
const MANAGER_PIN = '1020';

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

  const [orders, setOrders] = useState<Order[]>(() => {
    try {
      const saved = localStorage.getItem(ORDERS_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [latestOrder, setLatestOrder] = useState<Order | null>(null);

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

  useEffect(() => {
    localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(orders));
  }, [orders]);

  useEffect(() => {
    localStorage.setItem(MENU_STORAGE_KEY, JSON.stringify(menuItems));
  }, [menuItems]);

  const totalItems = cartItems.reduce((sum, item) => sum + item.quantity, 0);

  const handleAddToCart = (item: MenuItem) => {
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
      <Navbar
        cartCount={totalItems}
        isAdminView={isAdminRoute}
        onCartClick={() => setIsCartOpen(true)}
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

              <button
                onClick={() => setLatestOrder(null)}
                className="w-full rounded-xl bg-stone-900 py-3 text-sm font-semibold text-white transition hover:bg-stone-800 cursor-pointer"
              >
                Back to Menu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}