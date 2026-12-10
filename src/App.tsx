import { useEffect, useState } from 'react';
import { CheckCircle2, Clock, Receipt, X } from 'lucide-react';
import Navbar from './components/Navbar';
import MenuPage from './pages/MenuPage';
import CartDrawer from './components/CartDrawer';
import type { CartItem, MenuItem, Order } from './types/menu';

const ORDERS_STORAGE_KEY = 'cafepilot_orders';

export default function App() {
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
    localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(orders));
  }, [orders]);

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

  return (
    <div className="min-h-screen bg-stone-50">
      <Navbar
        cartCount={totalItems}
        onCartClick={() => setIsCartOpen(true)}
      />

      <MenuPage onAddToCart={handleAddToCart} />

      <CartDrawer
        isOpen={isCartOpen}
        items={cartItems}
        onClose={() => setIsCartOpen(false)}
        onUpdateQuantity={handleUpdateQuantity}
        onRemoveItem={handleRemoveItem}
        onPlaceOrder={handlePlaceOrder}
      />

      {/* Order Confirmation Receipt Modal */}
      {latestOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => setLatestOrder(null)}
            className="fixed inset-0 bg-stone-900/60 backdrop-blur-xs"
          />

          <div className="relative z-10 w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl">
            {/* Top Banner */}
            <div className="bg-emerald-700 px-6 py-5 text-white">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="h-6 w-6 shrink-0" />
                  <div>
                    <h2 className="text-lg font-bold">Order Confirmed!</h2>
                    <p className="text-xs text-emerald-100">
                      Your order has been sent to the kitchen.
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

            {/* Receipt Body */}
            <div className="p-6 space-y-4">
              {/* Token & Table */}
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

              {/* Ordered Items */}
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

              {/* Total */}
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