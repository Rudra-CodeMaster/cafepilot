import { useState } from 'react';
import {
  CheckCircle2,
  ChefHat,
  Clock,
  IndianRupee,
  Package,
  UtensilsCrossed,
} from 'lucide-react';
import type { MenuItem, Order, OrderStatus } from '../types/menu';

interface AdminPageProps {
  orders: Order[];
  menuItems: MenuItem[];
  onUpdateOrderStatus: (orderId: string, status: OrderStatus) => void;
  onToggleStock: (itemId: string) => void;
}

const STATUS_BADGE: Record<OrderStatus, string> = {
  Pending: 'bg-amber-100 text-amber-800 border-amber-200',
  Preparing: 'bg-blue-100 text-blue-800 border-blue-200',
  Ready: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  Served: 'bg-stone-100 text-stone-600 border-stone-200',
};

const NEXT_STATUS: Partial<Record<OrderStatus, { label: string; next: OrderStatus }>> = {
  Pending: { label: 'Send to Kitchen', next: 'Preparing' },
  Preparing: { label: 'Mark Ready', next: 'Ready' },
  Ready: { label: 'Mark Served', next: 'Served' },
};

export default function AdminPage({
  orders,
  menuItems,
  onUpdateOrderStatus,
  onToggleStock,
}: AdminPageProps) {
  const [activeTab, setActiveTab] = useState<'orders' | 'stock'>('orders');
  const [statusFilter, setStatusFilter] = useState<'All' | OrderStatus>('All');

  const activeOrdersCount = orders.filter((o) => o.status !== 'Served').length;
  const totalRevenue = orders.reduce((sum, o) => sum + o.total, 0);

  const filteredOrders =
    statusFilter === 'All'
      ? orders
      : orders.filter((o) => o.status === statusFilter);

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-stone-900 flex items-center gap-2">
            <ChefHat className="h-6 w-6 text-amber-700" />
            Manager &amp; Kitchen Panel
          </h1>
          <p className="mt-1 text-sm text-stone-500">
            Verify incoming orders, send them to kitchen, and manage item stock.
          </p>
        </div>

        {/* Tab Switcher */}
        <div className="inline-flex rounded-xl border border-stone-200 bg-white p-1 shadow-xs">
          <button
            onClick={() => setActiveTab('orders')}
            className={`flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold transition cursor-pointer ${
              activeTab === 'orders'
                ? 'bg-stone-900 text-white'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <UtensilsCrossed className="h-4 w-4" />
            Live Orders ({activeOrdersCount})
          </button>
          <button
            onClick={() => setActiveTab('stock')}
            className={`flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold transition cursor-pointer ${
              activeTab === 'stock'
                ? 'bg-stone-900 text-white'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <Package className="h-4 w-4" />
            Menu Stock
          </button>
        </div>
      </div>

      {/* Quick Stats */}
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-stone-200 bg-white p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">
            Total Orders
          </p>
          <p className="mt-2 text-3xl font-extrabold text-stone-900">
            {orders.length}
          </p>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-amber-700">
            Active Orders
          </p>
          <p className="mt-2 text-3xl font-extrabold text-amber-700">
            {activeOrdersCount}
          </p>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
            Today&apos;s Revenue
          </p>
          <p className="mt-2 flex items-center text-3xl font-extrabold text-emerald-700">
            <IndianRupee className="h-6 w-6" />
            {totalRevenue}
          </p>
        </div>
      </div>

      {/* TAB 1: LIVE ORDERS */}
      {activeTab === 'orders' && (
        <section className="mt-8">
          {/* Status Filter Pills */}
          <div className="flex flex-wrap gap-2">
            {(['All', 'Pending', 'Preparing', 'Ready', 'Served'] as const).map(
              (status) => (
                <button
                  key={status}
                  onClick={() => setStatusFilter(status)}
                  className={`rounded-full px-4 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    statusFilter === status
                      ? 'bg-amber-700 text-white'
                      : 'bg-white border border-stone-200 text-stone-600 hover:bg-stone-100'
                  }`}
                >
                  {status}
                </button>
              )
            )}
          </div>

          {filteredOrders.length === 0 ? (
            <div className="mt-6 rounded-3xl border border-dashed border-stone-300 bg-white py-14 text-center">
              <p className="text-sm font-semibold text-stone-700">
                No orders found
              </p>
              <p className="mt-1 text-xs text-stone-500">
                Orders placed from the customer menu will appear here instantly.
              </p>
            </div>
          ) : (
            <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {filteredOrders.map((order) => {
                const nextAction = NEXT_STATUS[order.status];

                return (
                  <div
                    key={order.id}
                    className="flex flex-col justify-between rounded-2xl border border-stone-200 bg-white p-5 shadow-xs"
                  >
                    <div>
                      {/* Card Top */}
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-lg font-extrabold text-stone-900">
                            {order.tokenNumber}
                          </span>
                          <p className="text-sm font-semibold text-stone-700">
                            {order.customerName} •{' '}
                            <span className="text-amber-700">
                              {order.tableNumber}
                            </span>
                          </p>
                        </div>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${STATUS_BADGE[order.status]}`}
                        >
                          {order.status}
                        </span>
                      </div>

                      <p className="mt-1 flex items-center gap-1 text-xs text-stone-400">
                        <Clock className="h-3.5 w-3.5" />
                        {order.createdAt}
                      </p>

                      {/* Items List */}
                      <ul className="mt-4 space-y-1.5 border-t border-stone-100 pt-3 text-sm">
                        {order.items.map((item) => (
                          <li
                            key={item.id}
                            className="flex justify-between text-stone-700"
                          >
                            <span>
                              <span className="font-bold text-stone-900">
                                {item.quantity}x
                              </span>{' '}
                              {item.name}
                            </span>
                            <span className="text-stone-500">
                              ₹{item.price * item.quantity}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {/* Footer Action */}
                    <div className="mt-5 border-t border-stone-100 pt-3">
                      <div className="mb-3 flex items-center justify-between text-sm font-bold text-stone-900">
                        <span>Total (incl. GST)</span>
                        <span>₹{order.total}</span>
                      </div>

                      {nextAction ? (
                        <button
                          onClick={() =>
                            onUpdateOrderStatus(order.id, nextAction.next)
                          }
                          className="w-full rounded-xl bg-amber-700 py-2.5 text-xs font-bold text-white transition hover:bg-amber-800 cursor-pointer"
                        >
                          {nextAction.label}
                        </button>
                      ) : (
                        <div className="flex items-center justify-center gap-1.5 rounded-xl bg-stone-100 py-2.5 text-xs font-semibold text-stone-500">
                          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                          Order Completed
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 2: MENU STOCK TOGGLE */}
      {activeTab === 'stock' && (
        <section className="mt-8">
          <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white">
            <ul className="divide-y divide-stone-100">
              {menuItems.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-4 px-5 py-4"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={item.image}
                      alt={item.name}
                      className="h-12 w-12 shrink-0 rounded-xl object-cover"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-stone-900">
                        {item.name}
                      </p>
                      <p className="text-xs text-stone-500">
                        {item.category} • ₹{item.price}
                      </p>
                    </div>
                  </div>

                  <button
                    onClick={() => onToggleStock(item.id)}
                    className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-bold transition cursor-pointer ${
                      item.inStock
                        ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                        : 'bg-red-100 text-red-700 hover:bg-red-200'
                    }`}
                  >
                    {item.inStock ? 'In Stock' : 'Out of Stock'}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
    </main>
  );
}