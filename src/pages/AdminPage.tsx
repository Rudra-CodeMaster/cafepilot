import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChefHat,
  Clock,
  Copy,
  Download,
  IndianRupee,
  Package,
  Pencil,
  Plus,
  QrCode,
  Trash2,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import type { MenuCategory, MenuItem, Order, OrderStatus } from '../types/menu';
import {
  API_BASE,
  apiCreateTable,
  apiDeleteTable,
  apiFetchTables,
  apiUploadImage,
} from '../lib/api';

interface AdminPageProps {
  orders: Order[];
  menuItems: MenuItem[];
  onUpdateOrderStatus: (orderId: string, status: OrderStatus) => void;
  onToggleStock: (itemId: string) => void;
  onAddMenuItem: (item: Omit<MenuItem, 'id'>) => void;
  onUpdateMenuItem: (item: MenuItem) => void;
  onDeleteMenuItem: (itemId: string) => void;
}

interface CafeTable {
  id: number;
  table_number: number;
  qr_token: string;
  qr_image_url?: string;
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

const ITEM_CATEGORIES: Exclude<MenuCategory, 'All'>[] = [
  'Hot Beverages',
  'Cold Coffee & Shakes',
  'Quick Bites & Fries',
  'Burgers & Sandwiches',
  'Pizza & Pasta',
  'Desserts & Bakery',
];

const DEFAULT_ITEM_IMAGE =
  'https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=600&q=80';

export default function AdminPage({
  orders,
  menuItems,
  onUpdateOrderStatus,
  onToggleStock,
  onAddMenuItem,
  onUpdateMenuItem,
  onDeleteMenuItem,
}: AdminPageProps) {
  const [activeTab, setActiveTab] = useState<'orders' | 'stock' | 'tables'>('orders');
  const [statusFilter, setStatusFilter] = useState<'All' | OrderStatus>('All');

  // Tables & QR State
  const [tables, setTables] = useState<CafeTable[]>([]);
  const [tableInput, setTableInput] = useState('');
  const [tableMessage, setTableMessage] = useState('');
  const [isLoadingTables, setIsLoadingTables] = useState(false);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);

  // Add / Edit Menu Item Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [category, setCategory] = useState<Exclude<MenuCategory, 'All'>>('Hot Beverages');
  const [image, setImage] = useState('');
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [isVeg, setIsVeg] = useState(true);
  const [isBestseller, setIsBestseller] = useState(false);

  const activeOrdersCount = orders.filter((o) => o.status !== 'Served').length;
  const totalRevenue = orders.reduce((sum, o) => sum + o.total, 0);

  const filteredOrders =
    statusFilter === 'All'
      ? orders
      : orders.filter((o) => o.status === statusFilter);

  // Filter existing tables live as you type (for finding/re-downloading torn QR codes)
  const filteredTables = tableInput.trim()
    ? tables.filter((t) => String(t.table_number) === tableInput.trim())
    : tables;

  const existingTableMatch = tableInput.trim()
    ? tables.find((t) => String(t.table_number) === tableInput.trim())
    : undefined;

  const loadTables = async () => {
    setIsLoadingTables(true);
    try {
      const data = await apiFetchTables();
      setTables(data);
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoadingTables(false);
    }
  };

  useEffect(() => {
    loadTables();
  }, []);

  const handleCreateTable = async () => {
    const num = Number(tableInput);
    if (!num || num <= 0) {
      setTableMessage('Enter a valid table number.');
      return;
    }
    if (tables.some((t) => t.table_number === num)) {
      setTableMessage(`Table ${num} already exists! Showing its exact QR code below.`);
      return;
    }
    try {
      const created = await apiCreateTable(num);
      setTables((prev) =>
        [...prev, created].sort((a, b) => a.table_number - b.table_number)
      );
      setTableMessage(`Created Table ${num} with a new QR code.`);
      setTableInput('');
    } catch (err: any) {
      setTableMessage(err.message || 'Failed to create table');
    }
  };

  const handleDeleteTable = async (tableId: number) => {
    if (!confirm('Delete this table and its QR code?')) return;
    try {
      await apiDeleteTable(tableId);
      setTables((prev) => prev.filter((t) => t.id !== tableId));
    } catch (err: any) {
      alert(err.message || 'Failed to delete table');
    }
  };

  const handleCopyLink = (qrToken: string) => {
    const link = `${window.location.origin}/?qr=${qrToken}`;
    navigator.clipboard.writeText(link);
    setCopiedToken(qrToken);
    setTimeout(() => setCopiedToken(null), 2000);
  };

  const openAddModal = () => {
    setEditingItem(null);
    setName('');
    setDescription('');
    setPrice('');
    setCategory('Hot Beverages');
    setImage('');
    setIsVeg(true);
    setIsBestseller(false);
    setIsModalOpen(true);
  };

  const openEditModal = (item: MenuItem) => {
    setEditingItem(item);
    setName(item.name);
    setDescription(item.description);
    setPrice(String(item.price));
    setCategory(item.category);
    setImage(item.image);
    setIsVeg(item.isVeg);
    setIsBestseller(Boolean(item.isBestseller));
    setIsModalOpen(true);
  };

  const handleSaveItem = (e: React.FormEvent) => {
    e.preventDefault();
    const numericPrice = Number(price);
    if (!name.trim() || numericPrice <= 0) return;

    const cleanImage = image.trim() || DEFAULT_ITEM_IMAGE;

    if (editingItem) {
      onUpdateMenuItem({
        ...editingItem,
        name: name.trim(),
        description: description.trim() || 'Freshly prepared at CafePilot.',
        price: numericPrice,
        category,
        image: cleanImage,
        isVeg,
        isBestseller,
      });
    } else {
      onAddMenuItem({
        name: name.trim(),
        description: description.trim() || 'Freshly prepared at CafePilot.',
        price: numericPrice,
        category,
        image: cleanImage,
        isVeg,
        isBestseller,
        inStock: true,
      });
    }

    setIsModalOpen(false);
  };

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
            Verify incoming orders, send them to kitchen, and manage your menu &amp; table QRs.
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
            Menu &amp; Stock ({menuItems.length})
          </button>
          <button
            onClick={() => setActiveTab('tables')}
            className={`flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold transition cursor-pointer ${
              activeTab === 'tables'
                ? 'bg-stone-900 text-white'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <QrCode className="h-4 w-4" />
            Tables &amp; QR ({tables.length})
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

      {/* TAB 2: MENU MANAGEMENT & STOCK */}
      {activeTab === 'stock' && (
        <section className="mt-8">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-bold text-stone-900">
              Cafe Menu Items
            </h2>
            <button
              onClick={openAddModal}
              className="flex items-center gap-1.5 rounded-xl bg-amber-700 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-amber-800 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Add New Item
            </button>
          </div>

          <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white">
            <ul className="divide-y divide-stone-100">
              {menuItems.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={item.image}
                      alt={item.name}
                      className="h-12 w-12 shrink-0 rounded-xl object-cover"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-bold text-stone-900">
                          {item.name}
                        </p>
                        {item.isBestseller && (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                            Bestseller
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-stone-500">
                        {item.category} • ₹{item.price} •{' '}
                        {item.isVeg ? 'Veg' : 'Non-Veg'}
                      </p>
                    </div>
                  </div>

                  {/* Stock Toggle, Edit & Delete */}
                  <div className="flex items-center justify-end gap-2 shrink-0">
                    <button
                      onClick={() => onToggleStock(item.id)}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                        item.inStock
                          ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                          : 'bg-red-100 text-red-700 hover:bg-red-200'
                      }`}
                    >
                      {item.inStock ? 'In Stock' : 'Out of Stock'}
                    </button>

                    <button
                      onClick={() => openEditModal(item)}
                      title="Edit item"
                      className="rounded-lg border border-stone-200 p-2 text-stone-600 transition hover:bg-stone-100 hover:text-stone-900 cursor-pointer"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>

                    <button
                      onClick={() => onDeleteMenuItem(item.id)}
                      title="Delete item"
                      className="rounded-lg border border-stone-200 p-2 text-stone-500 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* TAB 3: TABLES & QR CODES */}
      {activeTab === 'tables' && (
        <section className="mt-8">
          <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-bold text-stone-900">
                Table QR Codes
              </h2>
              <p className="text-xs text-stone-500">
                Search an existing table number to re-download its exact QR code, or click Add Table to create a new one.
              </p>
            </div>

            <div className="flex flex-col items-end gap-1.5">
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  value={tableInput}
                  onChange={(e) => {
                    setTableInput(e.target.value);
                    setTableMessage('');
                  }}
                  placeholder="Search / Table #"
                  className="w-36 rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-900 outline-none focus:border-amber-700"
                />
                {tableInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setTableInput('');
                      setTableMessage('');
                    }}
                    className="rounded-xl border border-stone-200 px-3 py-2 text-xs font-semibold text-stone-600 hover:bg-stone-100 cursor-pointer"
                  >
                    Clear
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleCreateTable}
                  disabled={Boolean(existingTableMatch)}
                  className="flex items-center gap-1.5 rounded-xl bg-amber-700 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-amber-800 disabled:opacity-40 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  Add Table
                </button>
              </div>
              {tableMessage && (
                <p className="text-[11px] font-semibold text-amber-800">
                  {tableMessage}
                </p>
              )}
              {existingTableMatch && !tableMessage && (
                <p className="text-[11px] font-semibold text-emerald-700">
                  Table {existingTableMatch.table_number} exists — exact QR shown below (ready to re-download).
                </p>
              )}
            </div>
          </div>

          {isLoadingTables ? (
            <div className="rounded-3xl border border-dashed border-stone-300 bg-white py-14 text-center text-sm text-stone-500">
              Loading tables...
            </div>
          ) : filteredTables.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-stone-300 bg-white py-14 text-center">
              <QrCode className="mx-auto h-8 w-8 text-stone-400" />
              <p className="mt-2 text-sm font-semibold text-stone-700">
                {tableInput.trim()
                  ? `Table ${tableInput.trim()} does not exist yet`
                  : 'No tables yet'}
              </p>
              <p className="mt-1 text-xs text-stone-500">
                {tableInput.trim()
                  ? 'Click "Add Table" above to create it and generate its QR code.'
                  : 'Add a table number above to generate its unique QR code.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredTables.map((table) => {
                const qrPngUrl = `${API_BASE}/tables/${table.qr_token}/qr`;
                return (
                  <div
                    key={table.id}
                    className="flex flex-col items-center rounded-2xl border border-stone-200 bg-white p-5 shadow-xs"
                  >
                    <div className="flex w-full items-center justify-between">
                      <span className="text-base font-extrabold text-stone-900">
                        Table {table.table_number}
                      </span>
                      <button
                        onClick={() => handleDeleteTable(table.id)}
                        title="Delete table"
                        className="rounded-lg border border-stone-200 p-1.5 text-stone-400 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="my-4 rounded-2xl border border-stone-100 bg-stone-50 p-3">
                      <img
                        src={qrPngUrl}
                        alt={`QR Code for Table ${table.table_number}`}
                        className="h-40 w-40 object-contain"
                      />
                    </div>

                    <p className="mb-3 w-full truncate text-center font-mono text-[10px] text-stone-400">
                      {table.qr_token}
                    </p>

                    <div className="flex w-full gap-2">
                      <button
                        onClick={() => handleCopyLink(table.qr_token)}
                        className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-stone-200 py-2 text-xs font-bold text-stone-700 transition hover:bg-stone-100 cursor-pointer"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        {copiedToken === table.qr_token ? 'Copied!' : 'Copy Link'}
                      </button>
                      <a
                        href={qrPngUrl}
                        download={`table-${table.table_number}-qr.png`}
                        target="_blank"
                        rel="noreferrer"
                        className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-stone-900 py-2 text-xs font-bold text-white transition hover:bg-stone-800"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download QR
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ADD / EDIT MENU ITEM MODAL */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => setIsModalOpen(false)}
            className="fixed inset-0 bg-stone-900/60 backdrop-blur-xs"
          />

          <div className="relative z-10 w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <h3 className="text-lg font-bold text-stone-900">
                {editingItem ? 'Edit Menu Item' : 'Add New Menu Item'}
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="rounded-full p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveItem} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">
                  Item Name *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Mocha Frappe"
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm text-stone-900 outline-none focus:border-amber-700"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-stone-700">
                    Price (₹) *
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    placeholder="220"
                    className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm text-stone-900 outline-none focus:border-amber-700"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-stone-700">
                    Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) =>
                      setCategory(e.target.value as Exclude<MenuCategory, 'All'>)
                    }
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 outline-none focus:border-amber-700"
                  >
                    {ITEM_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Short description of the item..."
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm text-stone-900 outline-none focus:border-amber-700"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">
                  Upload Image from Device
                </label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setIsUploadingImage(true);
                    try {
                      const uploadedUrl = await apiUploadImage(file);
                      setImage(uploadedUrl);
                    } catch (err: any) {
                      alert(err.message || 'Image upload failed');
                    } finally {
                      setIsUploadingImage(false);
                    }
                  }}
                  className="w-full rounded-xl border border-stone-300 bg-stone-50 px-3 py-2 text-xs text-stone-700 file:mr-3 file:rounded-lg file:border-0 file:bg-amber-700 file:px-3 file:py-1 file:text-xs file:font-bold file:text-white hover:file:bg-amber-800 cursor-pointer"
                />
                {isUploadingImage && (
                  <p className="mt-1 text-[11px] font-semibold text-amber-700">
                    Uploading image...
                  </p>
                )}
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">
                  Image URL (auto-filled on upload, or paste a link)
                </label>
                <input
                  type="url"
                  value={image}
                  onChange={(e) => setImage(e.target.value)}
                  placeholder="https://images.unsplash.com/..."
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm text-stone-900 outline-none focus:border-amber-700"
                />
              </div>

              <div className="flex items-center gap-6 pt-1">
                <label className="flex items-center gap-2 text-xs font-semibold text-stone-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isVeg}
                    onChange={(e) => setIsVeg(e.target.checked)}
                    className="h-4 w-4 rounded accent-emerald-600"
                  />
                  Pure Veg
                </label>

                <label className="flex items-center gap-2 text-xs font-semibold text-stone-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isBestseller}
                    onChange={(e) => setIsBestseller(e.target.checked)}
                    className="h-4 w-4 rounded accent-amber-700"
                  />
                  Mark as Bestseller
                </label>
              </div>

              <div className="flex gap-2.5 pt-3">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="flex-1 rounded-xl border border-stone-200 py-2.5 text-xs font-bold text-stone-700 hover:bg-stone-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isUploadingImage}
                  className="flex-1 rounded-xl bg-stone-900 py-2.5 text-xs font-bold text-white hover:bg-stone-800 disabled:opacity-50 cursor-pointer"
                >
                  {editingItem ? 'Save Changes' : 'Add to Menu'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}