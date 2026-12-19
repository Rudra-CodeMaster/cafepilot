import { useEffect, useState } from 'react';
import { Hash, Lock, Minus, Plus, ShoppingBag, Trash2, User, X } from 'lucide-react';
import type { CartItem } from '../types/menu';
import { apiFetchTables, apiValidateQR } from '../lib/api';

interface CartDrawerProps {
  isOpen: boolean;
  items: CartItem[];
  onClose: () => void;
  onUpdateQuantity: (id: string, delta: number) => void;
  onRemoveItem: (id: string) => void;
  onPlaceOrder: (customerName: string, tableNumber: string) => void;
}

const FALLBACK_TABLES = [
  'Table 1',
  'Table 2',
  'Table 3',
  'Table 4',
  'Table 5',
  'Table 6',
  'Table 7',
  'Table 8',
  'Takeaway',
];

export default function CartDrawer({
  isOpen,
  items,
  onClose,
  onUpdateQuantity,
  onRemoveItem,
  onPlaceOrder,
}: CartDrawerProps) {
  const [customerName, setCustomerName] = useState('');
  const [tableOptions, setTableOptions] = useState<string[]>(FALLBACK_TABLES);
  const [tableNumber, setTableNumber] = useState('Table 1');
  const [isQrLocked, setIsQrLocked] = useState(false);

  useEffect(() => {
    const qrToken = new URLSearchParams(window.location.search).get('qr');

    if (qrToken) {
      apiValidateQR(qrToken)
        .then((data: { table_number?: number }) => {
          if (data?.table_number !== undefined) {
            setTableNumber(`Table ${data.table_number}`);
            setIsQrLocked(true);
          }
        })
        .catch(() => {
          setIsQrLocked(false);
        });
      return;
    }

    setIsQrLocked(false);
    if (!isOpen) return;

    apiFetchTables()
      .then((rows: { table_number: number }[]) => {
        if (!Array.isArray(rows) || rows.length === 0) return;
        const dynamicOptions = rows
          .map((t) => t.table_number)
          .sort((a, b) => a - b)
          .map((n) => `Table ${n}`);
        const options = [...dynamicOptions, 'Takeaway'];
        setTableOptions(options);
        setTableNumber((prev) => (options.includes(prev) ? prev : options[0]));
      })
      .catch(() => {
        // Keep fallback options if unauthenticated or backend is offline
      });
  }, [isOpen]);

  if (!isOpen) return null;

  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const gst = Math.round(subtotal * 0.05);
  const total = subtotal + gst;
  const isFormValid = customerName.trim().length > 0 && tableNumber.trim().length > 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isFormValid) return;

    onPlaceOrder(customerName.trim(), tableNumber);
    setCustomerName('');
    if (!isQrLocked) {
      setTableNumber(tableOptions[0] || 'Table 1');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      {/* Backdrop */}
      <div
        onClick={onClose}
        className="fixed inset-0 bg-stone-900/50 backdrop-blur-xs transition-opacity"
      />

      {/* Drawer Panel */}
      <aside className="relative z-10 flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-5 w-5 text-amber-700" />
            <h2 className="text-lg font-bold text-stone-900">Your Order</h2>
          </div>
          <button
            onClick={onClose}
            className="rounded-full p-1.5 text-stone-500 transition hover:bg-stone-100 hover:text-stone-900 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Cart Items */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-stone-100 text-stone-400">
                <ShoppingBag className="h-8 w-8" />
              </div>
              <p className="mt-4 text-sm font-semibold text-stone-800">
                Your cart is empty
              </p>
              <p className="mt-1 text-xs text-stone-500">
                Add some fresh coffee or snacks from the menu to get started.
              </p>
            </div>
          ) : (
            <ul className="space-y-4">
              {items.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center gap-3 rounded-2xl border border-stone-200 p-3"
                >
                  <img
                    src={item.image}
                    alt={item.name}
                    className="h-16 w-16 shrink-0 rounded-xl object-cover"
                  />

                  <div className="flex-1 min-w-0">
                    <h3 className="truncate text-sm font-semibold text-stone-900">
                      {item.name}
                    </h3>
                    <p className="text-xs font-medium text-stone-500">
                      ₹{item.price} each
                    </p>

                    <div className="mt-2 flex items-center justify-between">
                      {/* Quantity Controls */}
                      <div className="flex items-center gap-2 rounded-lg border border-stone-200 bg-stone-50 px-1.5 py-0.5">
                        <button
                          type="button"
                          onClick={() => onUpdateQuantity(item.id, -1)}
                          className="p-1 text-stone-600 hover:text-stone-900 cursor-pointer"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="min-w-5 text-center text-xs font-bold text-stone-900">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => onUpdateQuantity(item.id, 1)}
                          className="p-1 text-stone-600 hover:text-stone-900 cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="flex items-center gap-3">
                        <span className="text-sm font-bold text-stone-900">
                          ₹{item.price * item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => onRemoveItem(item.id)}
                          className="text-stone-400 transition hover:text-red-600 cursor-pointer"
                          title="Remove item"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Customer Details, Bill Summary & Checkout */}
        {items.length > 0 && (
          <form
            onSubmit={handleSubmit}
            className="border-t border-stone-200 bg-stone-50 px-5 py-4 space-y-4"
          >
            {/* Customer Name & Table Number */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-stone-700">
                  <User className="h-3.5 w-3.5 text-amber-700" />
                  Your Name
                </label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="e.g. Rudra"
                  className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 outline-none transition focus:border-amber-700 focus:ring-2 focus:ring-amber-700/20"
                />
              </div>

              <div>
                <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-stone-700">
                  {isQrLocked ? (
                    <Lock className="h-3.5 w-3.5 text-emerald-700" />
                  ) : (
                    <Hash className="h-3.5 w-3.5 text-amber-700" />
                  )}
                  Table No.
                </label>
                {isQrLocked ? (
                  <div className="flex w-full items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-bold text-emerald-800">
                    <span>{tableNumber}</span>
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700">
                      QR Verified
                    </span>
                  </div>
                ) : (
                  <select
                    value={tableNumber}
                    onChange={(e) => setTableNumber(e.target.value)}
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 outline-none transition focus:border-amber-700 focus:ring-2 focus:ring-amber-700/20"
                  >
                    {tableOptions.map((table) => (
                      <option key={table} value={table}>
                        {table}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            {/* Bill Breakdown */}
            <div className="space-y-1.5 border-t border-stone-200 pt-3 text-sm">
              <div className="flex justify-between text-stone-600">
                <span>Subtotal</span>
                <span>₹{subtotal}</span>
              </div>
              <div className="flex justify-between text-stone-600">
                <span>GST (5%)</span>
                <span>₹{gst}</span>
              </div>
              <div className="flex justify-between border-t border-stone-200 pt-2 text-base font-bold text-stone-900">
                <span>Total</span>
                <span>₹{total}</span>
              </div>
            </div>

            <button
              type="submit"
              disabled={!isFormValid}
              className={`w-full rounded-xl py-3 text-sm font-semibold text-white shadow-sm transition ${
                isFormValid
                  ? 'bg-amber-700 hover:bg-amber-800 active:scale-[0.99] cursor-pointer'
                  : 'bg-stone-300 text-stone-500 cursor-not-allowed'
              }`}
            >
              Place Order • ₹{total}
            </button>
          </form>
        )}
      </aside>
    </div>
  );
}