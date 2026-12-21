import { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  BellRing,
  CheckCircle2,
  ChefHat,
  Clock,
  Copy,
  Download,
  IndianRupee,
  Package,
  Pencil,
  Plus,
  Printer,
  QrCode,
  Receipt,
  Search,
  Trash2,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import type { MenuItem, Order, OrderStatus, ServiceAlert } from '../types/menu';
import {
  API_BASE,
  apiCloseTableBill,
  apiCreateTable,
  apiDeleteCategory,
  apiDeleteTable,
  apiDismissServiceAlert,
  apiFetchServiceAlerts,
  apiFetchTables,
  apiUploadImage,
} from '../lib/api';
import SalesAnalysis from '../components/SalesAnalysis';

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

const BOARD_COLUMNS: {
  status: 'Pending' | 'Preparing' | 'Ready';
  title: string;
  subtitle: string;
  headerBg: string;
  badgeBg: string;
  accentBorder: string;
  actionLabel: string;
  nextStatus: OrderStatus;
  btnClass: string;
}[] = [
  {
    status: 'Pending',
    title: 'Pending',
    subtitle: 'Waiting for kitchen',
    headerBg: 'bg-amber-50 border-amber-200',
    badgeBg: 'bg-amber-600 text-white',
    accentBorder: 'border-l-4 border-l-amber-500',
    actionLabel: 'Send to Kitchen',
    nextStatus: 'Preparing',
    btnClass: 'bg-amber-600 hover:bg-amber-700 text-white',
  },
  {
    status: 'Preparing',
    title: 'Preparing',
    subtitle: 'Currently cooking',
    headerBg: 'bg-blue-50 border-blue-200',
    badgeBg: 'bg-blue-600 text-white',
    accentBorder: 'border-l-4 border-l-blue-500',
    actionLabel: 'Mark Ready',
    nextStatus: 'Ready',
    btnClass: 'bg-blue-600 hover:bg-blue-700 text-white',
  },
  {
    status: 'Ready',
    title: 'Ready',
    subtitle: 'Ready to serve',
    headerBg: 'bg-emerald-50 border-emerald-200',
    badgeBg: 'bg-emerald-600 text-white',
    accentBorder: 'border-l-4 border-l-emerald-500',
    actionLabel: 'Mark Served',
    nextStatus: 'Served',
    btnClass: 'bg-emerald-600 hover:bg-emerald-700 text-white',
  },
];

const DEFAULT_ITEM_CATEGORIES: string[] = [
  'Hot Beverages',
  'Cold Coffee & Shakes',
  'Quick Bites & Fries',
  'Burgers & Sandwiches',
  'Pizza & Pasta',
  'Desserts & Bakery',
];

const DEFAULT_ITEM_IMAGE =
  'https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=600&q=80';

function printThermalKOT(order: Order) {
  const win = window.open('', '_blank', 'width=320,height=600');
  if (!win) {
    alert('Please allow popups to print the KOT receipt.');
    return;
  }

  const rows = order.items
    .map(
      (i) =>
        `<tr><td style="font-weight:bold;padding:4px 0;vertical-align:top;">${i.quantity}x</td><td style="padding:4px 0 4px 8px;">${i.name}</td></tr>`
    )
    .join('');

  win.document.write(`
    <html>
      <head>
        <title>KOT ${order.tokenNumber}</title>
        <style>
          @page { size: 80mm auto; margin: 4mm; }
          body { font-family: monospace; width: 72mm; margin: 0 auto; font-size: 13px; color: #000; }
          h2 { text-align: center; margin: 0 0 6px; font-size: 16px; }
          .meta { border-top: 1px dashed #000; border-bottom: 1px dashed #000; padding: 6px 0; margin: 6px 0; line-height: 1.5; }
          table { width: 100%; border-collapse: collapse; margin-top: 6px; }
          .note { margin-top: 10px; padding: 6px; border: 1px solid #000; font-weight: bold; }
          .footer { margin-top: 12px; border-top: 1px dashed #000; padding-top: 6px; text-align: center; font-size: 11px; }
        </style>
      </head>
      <body onload="window.print(); window.close();">
        <h2>CAFEPILOT — KOT</h2>
        <div class="meta">
          <div><b>Table:</b> ${order.tableNumber}</div>
          <div><b>Serial:</b> ${order.tokenNumber} &nbsp; <b>PIN:</b> ${order.trackingToken || '-'}</div>
          <div><b>Name:</b> ${order.customerName}</div>
          <div><b>Time:</b> ${order.createdAt}</div>
        </div>
        <table>${rows}</table>
        ${order.cookingNote ? `<div class="note">NOTE: ${order.cookingNote}</div>` : ''}
        <div class="footer">Kitchen Order Ticket</div>
      </body>
    </html>
  `);
  win.document.close();
}

function mergeOrderItems(targetOrders: Order[]) {
  const itemMap = new Map<string, { name: string; qty: number; price: number }>();
  targetOrders.forEach((order) => {
    order.items.forEach((item) => {
      const key = `${item.name.toLowerCase()}-${item.price}`;
      const existing = itemMap.get(key);
      if (existing) {
        existing.qty += item.quantity;
      } else {
        itemMap.set(key, { name: item.name, qty: item.quantity, price: item.price });
      }
    });
  });
  return Array.from(itemMap.values());
}

function printCustomerBillHTML(
  tableNumber: number,
  guestLabel: string,
  targetOrders: Order[]
) {
  const win = window.open('', '_blank', 'width=340,height=650');
  if (!win) {
    alert('Please allow popups to print the customer bill.');
    return;
  }

  const mergedItems = mergeOrderItems(targetOrders);
  const subtotal = mergedItems.reduce((sum, i) => sum + i.qty * i.price, 0);
  const gst = Math.round(subtotal * 0.05);
  const grandTotal = subtotal + gst;
  const billTime = new Date().toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

  const rows = mergedItems
    .map(
      (i) => `
        <tr>
          <td style="padding:3px 0;">${i.name}</td>
          <td style="text-align:center;padding:3px 4px;">${i.qty}</td>
          <td style="text-align:right;padding:3px 0;">₹${i.qty * i.price}</td>
        </tr>`
    )
    .join('');

  win.document.write(`
    <html>
      <head>
        <title>Bill - Table ${tableNumber}</title>
        <style>
          @page { size: 80mm auto; margin: 4mm; }
          body { font-family: monospace; width: 72mm; margin: 0 auto; font-size: 12px; color: #000; }
          h2 { text-align: center; margin: 0; font-size: 16px; }
          .sub { text-align: center; font-size: 11px; margin-bottom: 8px; }
          .line { border-top: 1px dashed #000; margin: 6px 0; }
          table { width: 100%; border-collapse: collapse; }
          th { text-align: left; border-bottom: 1px dashed #000; padding-bottom: 4px; font-size: 11px; }
          .totals { margin-top: 6px; width: 100%; }
          .totals td { padding: 2px 0; }
          .grand { font-size: 14px; font-weight: bold; border-top: 1px dashed #000; padding-top: 5px; }
          .footer { text-align: center; margin-top: 12px; font-size: 11px; }
        </style>
      </head>
      <body onload="window.print(); window.close();">
        <h2>CAFEPILOT</h2>
        <div class="sub">Customer Tax Invoice</div>
        <div class="line"></div>
        <div><b>Table:</b> Table ${tableNumber}</div>
        <div><b>Guest:</b> ${guestLabel}</div>
        <div><b>Orders:</b> ${targetOrders.map((o) => o.tokenNumber).join(', ')}</div>
        <div><b>Date:</b> ${billTime}</div>
        <div class="line"></div>
        <table>
          <thead>
            <tr>
              <th>Item</th>
              <th style="text-align:center;">Qty</th>
              <th style="text-align:right;">Amt</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
        <div class="line"></div>
        <table class="totals">
          <tr><td>Subtotal</td><td style="text-align:right;">₹${subtotal}</td></tr>
          <tr><td>GST (5%)</td><td style="text-align:right;">₹${gst}</td></tr>
          <tr><td class="grand">TOTAL</td><td class="grand" style="text-align:right;">₹${grandTotal}</td></tr>
        </table>
        <div class="line"></div>
        <div class="footer">Thank you for visiting CafePilot!</div>
      </body>
    </html>
  `);
  win.document.close();
}

export default function AdminPage({
  orders,
  menuItems,
  onUpdateOrderStatus,
  onToggleStock,
  onAddMenuItem,
  onUpdateMenuItem,
  onDeleteMenuItem,
}: AdminPageProps) {
  const [activeTab, setActiveTab] = useState<'orders' | 'stock' | 'tables' | 'sales'>('orders');
  const [orderSearch, setOrderSearch] = useState('');

  const [alerts, setAlerts] = useState<ServiceAlert[]>([]);

  const [billModalTableNumber, setBillModalTableNumber] = useState<number | null>(null);
  const [billModalAlertId, setBillModalAlertId] = useState<number | null>(null);
  const [selectedBillGuest, setSelectedBillGuest] = useState<string>('ALL');
  const [isClosingBill, setIsClosingBill] = useState(false);

  const [tables, setTables] = useState<CafeTable[]>([]);
  const [tableInput, setTableInput] = useState('');
  const [tableMessage, setTableMessage] = useState('');
  const [isLoadingTables, setIsLoadingTables] = useState(false);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [category, setCategory] = useState<string>('Hot Beverages');
  const [customCategory, setCustomCategory] = useState('');
  const [image, setImage] = useState('');
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [isVeg, setIsVeg] = useState(true);
  const [isBestseller, setIsBestseller] = useState(false);

  const allCategories = useMemo(() => {
    const set = new Set<string>(DEFAULT_ITEM_CATEGORIES);
    menuItems.forEach((item) => {
      if (item.category?.trim()) set.add(item.category.trim());
    });
    return Array.from(set);
  }, [menuItems]);

  const activeOrdersCount = orders.filter((o) => o.status !== 'Served').length;
  const totalRevenue = orders.reduce((sum, o) => sum + o.total, 0);

  const filteredActiveOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter((o) => {
      if (o.status === 'Served') return false;
      if (!q) return true;
      const itemsMatch = o.items.some((i) => i.name.toLowerCase().includes(q));
      return (
        o.tokenNumber.toLowerCase().includes(q) ||
        (o.trackingToken || '').toLowerCase().includes(q) ||
        o.tableNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        itemsMatch
      );
    });
  }, [orders, orderSearch]);

  const openTableBills = useMemo(() => {
    const map = new Map<
      number,
      { tableNumber: number; orderCount: number; subtotal: number; guests: Set<string> }
    >();

    orders.forEach((o) => {
      if (o.isBilled) return;
      const numMatch = o.tableNumber.match(/\d+/);
      if (!numMatch) return;
      const tableNum = Number(numMatch[0]);
      const existing = map.get(tableNum);
      const guest = o.customerName || 'Guest';
      if (existing) {
        existing.orderCount += 1;
        existing.subtotal += o.total;
        existing.guests.add(guest);
      } else {
        map.set(tableNum, {
          tableNumber: tableNum,
          orderCount: 1,
          subtotal: o.total,
          guests: new Set([guest]),
        });
      }
    });

    return Array.from(map.values())
      .map((entry) => ({
        ...entry,
        guestsList: Array.from(entry.guests),
        grandTotal: entry.subtotal + Math.round(entry.subtotal * 0.05),
      }))
      .sort((a, b) => a.tableNumber - b.tableNumber);
  }, [orders]);

  const billModalUnpaidOrders = useMemo(() => {
    if (billModalTableNumber === null) return [];
    const label = `Table ${billModalTableNumber}`;
    return orders.filter(
      (o) =>
        o.tableNumber.toLowerCase() === label.toLowerCase() &&
        !o.isBilled
    );
  }, [billModalTableNumber, orders]);

  const billModalGuests = useMemo(() => {
    const map = new Map<string, number>();
    billModalUnpaidOrders.forEach((o) => {
      const g = o.customerName || 'Guest';
      map.set(g, (map.get(g) || 0) + o.total);
    });
    return Array.from(map.entries()).map(([guest, amt]) => ({ guest, amt }));
  }, [billModalUnpaidOrders]);

  const billModalSelectedOrders = useMemo(() => {
    if (selectedBillGuest === 'ALL') return billModalUnpaidOrders;
    return billModalUnpaidOrders.filter(
      (o) => (o.customerName || 'Guest') === selectedBillGuest
    );
  }, [billModalUnpaidOrders, selectedBillGuest]);

  const billModalMergedItems = useMemo(
    () => mergeOrderItems(billModalSelectedOrders),
    [billModalSelectedOrders]
  );

  const billModalSubtotal = billModalMergedItems.reduce(
    (s, i) => s + i.qty * i.price,
    0
  );
  const billModalGst = Math.round(billModalSubtotal * 0.05);
  const billModalGrandTotal = billModalSubtotal + billModalGst;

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

  useEffect(() => {
    const loadAlerts = () => {
      apiFetchServiceAlerts()
        .then((data) => setAlerts(data))
        .catch(() => {});
    };
    loadAlerts();
    const interval = setInterval(loadAlerts, 3000);
    return () => clearInterval(interval);
  }, []);

  const handleDismissAlert = async (alertId: number) => {
    try {
      await apiDismissServiceAlert(alertId);
      setAlerts((prev) => prev.filter((a) => a.id !== alertId));
    } catch (err) {
      console.error(err);
    }
  };

  const handleOpenBillModal = (tableNumber: number, alertId: number | null = null) => {
    setBillModalTableNumber(tableNumber);
    setBillModalAlertId(alertId);
    setSelectedBillGuest('ALL');
  };

  const handleMarkBillPaid = async () => {
    if (billModalTableNumber === null) return;
    setIsClosingBill(true);
    try {
      const targetCustomer =
        selectedBillGuest === 'ALL' ? undefined : selectedBillGuest;
      await apiCloseTableBill(billModalTableNumber, targetCustomer);

      const remainingAfter =
        selectedBillGuest === 'ALL'
          ? 0
          : billModalUnpaidOrders.filter(
              (o) => (o.customerName || 'Guest') !== selectedBillGuest
            ).length;

      if (remainingAfter === 0 && billModalAlertId !== null) {
        await apiDismissServiceAlert(billModalAlertId);
        setAlerts((prev) => prev.filter((a) => a.id !== billModalAlertId));
      }

      setBillModalTableNumber(null);
      setBillModalAlertId(null);
    } catch (err: any) {
      alert(err.message || 'Failed to mark bill as paid');
    } finally {
      setIsClosingBill(false);
    }
  };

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
    setCustomCategory('');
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
    setCustomCategory('');
    setImage(item.image);
    setIsVeg(item.isVeg);
    setIsBestseller(Boolean(item.isBestseller));
    setIsModalOpen(true);
  };

  const handleSaveItem = (e: React.FormEvent) => {
    e.preventDefault();
    const numericPrice = Number(price);
    const finalCategory =
      category === '__other__' ? customCategory.trim() : category;
    if (!name.trim() || numericPrice <= 0 || !finalCategory) return;

    const cleanImage = image.trim() || DEFAULT_ITEM_IMAGE;

    if (editingItem) {
      onUpdateMenuItem({
        ...editingItem,
        name: name.trim(),
        description: description.trim() || 'Freshly prepared at CafePilot.',
        price: numericPrice,
        category: finalCategory,
        image: cleanImage,
        isVeg,
        isBestseller,
      });
    } else {
      onAddMenuItem({
        name: name.trim(),
        description: description.trim() || 'Freshly prepared at CafePilot.',
        price: numericPrice,
        category: finalCategory,
        image: cleanImage,
        isVeg,
        isBestseller,
        inStock: true,
      });
    }

    setIsModalOpen(false);
  };

  return (
    <main className="mx-auto w-full max-w-[1440px] px-4 py-8 sm:px-6 lg:px-10">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-stone-900">
            <ChefHat className="h-6 w-6 text-amber-700" />
            Manager &amp; Kitchen Panel
          </h1>
          <p className="mt-1 text-sm text-stone-500">
            Verify today&apos;s live orders, manage menu &amp; table QRs, and export sales reports.
          </p>
        </div>

        <div className="inline-flex flex-wrap rounded-xl border border-stone-200 bg-white p-1 shadow-xs">
          <button
            onClick={() => setActiveTab('orders')}
            className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-semibold transition cursor-pointer ${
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
            className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-semibold transition cursor-pointer ${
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
            className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-semibold transition cursor-pointer ${
              activeTab === 'tables'
                ? 'bg-stone-900 text-white'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <QrCode className="h-4 w-4" />
            Tables &amp; QR ({tables.length})
          </button>
          <button
            onClick={() => setActiveTab('sales')}
            className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-semibold transition cursor-pointer ${
              activeTab === 'sales'
                ? 'bg-stone-900 text-white'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <BarChart3 className="h-4 w-4" />
            Sales Analysis
          </button>
        </div>
      </div>

      {/* LIVE SERVICE ALERTS BANNER */}
      {alerts.length > 0 && (
        <div className="mt-5 space-y-2">
          {alerts.map((alert) => (
            <div
              key={alert.id}
              className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 shadow-xs ${
                alert.alert_type === 'bill'
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                  : 'border-amber-300 bg-amber-50 text-amber-900'
              }`}
            >
              <div className="flex items-center gap-2.5 text-sm font-bold">
                {alert.alert_type === 'bill' ? (
                  <Receipt className="h-5 w-5 text-emerald-700" />
                ) : (
                  <BellRing className="h-5 w-5 text-amber-700 animate-pulse" />
                )}
                <span>
                  Table {alert.table_number} —{' '}
                  {alert.alert_type === 'bill' ? 'Requested Bill' : 'Called Waiter'}
                </span>
                <span className="text-xs font-medium opacity-70">
                  ({alert.created_at})
                </span>
              </div>

              <div className="flex items-center gap-2">
                {alert.alert_type === 'bill' && (
                  <button
                    type="button"
                    onClick={() => handleOpenBillModal(alert.table_number, alert.id)}
                    className="flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-800 cursor-pointer"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    View / Print Bill
                  </button>
                )}
                <button
                  onClick={() => handleDismissAlert(alert.id)}
                  className="rounded-lg border border-current/20 bg-white px-3 py-1.5 text-xs font-bold hover:bg-stone-50 cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Quick Stats */}
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-stone-200 bg-white p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">
            Today&apos;s Orders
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
        <section className="mt-8 space-y-6">
          <div className="flex flex-col gap-3 rounded-2xl border border-stone-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-bold text-stone-900">
                Active Kitchen Board
              </h2>
              <p className="text-xs text-stone-500">
                Orders move left → right. Served orders are archived in Sales Analysis.
              </p>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
              <input
                type="text"
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder="Search table, token, PIN, item..."
                className="w-full rounded-xl border border-stone-200 bg-stone-50 py-1.5 pl-8 pr-3 text-xs text-stone-900 outline-none focus:border-amber-700 focus:bg-white sm:w-64"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            {BOARD_COLUMNS.map((col) => {
              const colOrders = filteredActiveOrders.filter(
                (o) => o.status === col.status
              );

              return (
                <div
                  key={col.status}
                  className="flex flex-col rounded-2xl border border-stone-200 bg-stone-50/70 p-3"
                >
                  <div
                    className={`mb-3 flex items-center justify-between rounded-xl border px-3.5 py-2.5 ${col.headerBg}`}
                  >
                    <div>
                      <h3 className="text-sm font-extrabold text-stone-900">
                        {col.title}
                      </h3>
                      <p className="text-[11px] text-stone-500">
                        {col.subtitle}
                      </p>
                    </div>
                    <span
                      className={`flex h-7 min-w-7 items-center justify-center rounded-full px-2 text-xs font-extrabold ${col.badgeBg}`}
                    >
                      {colOrders.length}
                    </span>
                  </div>

                  <div className="flex max-h-[620px] flex-col gap-3 overflow-y-auto pr-0.5">
                    {colOrders.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-stone-300 bg-white/60 py-10 text-center text-xs text-stone-400">
                        No {col.title.toLowerCase()} orders
                      </div>
                    ) : (
                      colOrders.map((order) => {
                        const totalItems = order.items.reduce(
                          (s, i) => s + i.quantity,
                          0
                        );
                        return (
                          <div
                            key={order.id}
                            className={`rounded-xl border border-stone-200 bg-white p-4 shadow-xs ${col.accentBorder}`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="rounded-lg bg-stone-900 px-2 py-0.5 text-xs font-extrabold text-white">
                                  {order.tableNumber}
                                </span>
                                <span className="font-mono text-[11px] font-bold text-stone-500">
                                  {order.tokenNumber}
                                </span>
                                {order.trackingToken && (
                                  <span className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-900">
                                    PIN {order.trackingToken}
                                  </span>
                                )}
                              </div>
                              <span className="flex shrink-0 items-center gap-1 text-[11px] text-stone-400">
                                <Clock className="h-3 w-3" />
                                {order.createdAt}
                              </span>
                            </div>

                            <div className="mt-1.5 flex items-center justify-between">
                              <p className="text-xs font-bold text-stone-800">
                                {order.customerName}
                              </p>
                              <span className="text-[11px] font-semibold text-stone-500">
                                {totalItems} {totalItems === 1 ? 'item' : 'items'}
                              </span>
                            </div>

                            <ul className="mt-3 space-y-1.5 border-t border-stone-100 pt-2.5 text-xs">
                              {order.items.map((item) => (
                                <li
                                  key={item.id}
                                  className="flex items-center justify-between gap-2 text-stone-800"
                                >
                                  <span className="flex min-w-0 items-center gap-2">
                                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-amber-100 text-[10px] font-extrabold text-amber-900">
                                      {item.quantity}×
                                    </span>
                                    <span className="truncate font-semibold">
                                      {item.name}
                                    </span>
                                  </span>
                                  <span className="shrink-0 text-[11px] text-stone-500">
                                    ₹{item.price * item.quantity}
                                  </span>
                                </li>
                              ))}
                            </ul>

                            {order.cookingNote && (
                              <div className="mt-2.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900">
                                Note: {order.cookingNote}
                              </div>
                            )}

                            <div className="mt-3 flex items-center justify-between gap-2 border-t border-stone-100 pt-2.5">
                              <span className="text-sm font-extrabold text-emerald-700">
                                ₹{order.total}
                              </span>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => printThermalKOT(order)}
                                  title="Print 80mm KOT Receipt (no prices)"
                                  className="flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-bold text-stone-700 transition hover:bg-stone-100 cursor-pointer"
                                >
                                  <Printer className="h-3.5 w-3.5" />
                                  Print KOT
                                </button>
                                <button
                                  onClick={() =>
                                    onUpdateOrderStatus(order.id, col.nextStatus)
                                  }
                                  className={`rounded-lg px-3 py-1.5 text-xs font-bold shadow-xs transition cursor-pointer ${col.btnClass}`}
                                >
                                  {col.actionLabel}
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-xs">
            <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-bold text-stone-900">
                  <Receipt className="h-4 w-4 text-emerald-700" />
                  Open Table Bills — Unpaid ({openTableBills.length})
                </h2>
                <p className="text-xs text-stone-500">
                  Always accessible even after you click &quot;Done&quot; on an alert banner. Stays here until marked paid.
                </p>
              </div>
            </div>

            {openTableBills.length === 0 ? (
              <div className="rounded-xl border border-dashed border-stone-200 py-8 text-center text-xs text-stone-400">
                No unpaid table bills right now.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {openTableBills.map((tb) => (
                  <div
                    key={tb.tableNumber}
                    className="flex flex-col justify-between rounded-xl border border-emerald-200 bg-emerald-50/40 p-4"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="rounded-lg bg-stone-900 px-2.5 py-0.5 text-xs font-extrabold text-white">
                          Table {tb.tableNumber}
                        </span>
                        <span className="text-xs font-bold text-emerald-800">
                          ₹{tb.grandTotal}
                        </span>
                      </div>
                      <p className="mt-2 truncate text-xs font-semibold text-stone-800">
                        {tb.guestsList.join(', ')}
                      </p>
                      <p className="text-[11px] text-stone-500">
                        {tb.orderCount} unpaid {tb.orderCount === 1 ? 'order' : 'orders'} (incl. 5% GST)
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleOpenBillModal(tb.tableNumber, null)}
                      className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-700 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-800 cursor-pointer"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      View / Print Bill
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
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

          {/* Manage / Delete Categories */}
          {allCategories.length > 0 && (
            <div className="mb-4 flex flex-wrap items-center gap-2 rounded-2xl border border-stone-200 bg-white p-3.5">
              <span className="mr-1 text-xs font-bold text-stone-500">
                Categories:
              </span>
              {allCategories.map((cat) => {
                const count = menuItems.filter(
                  (m) => m.category.toLowerCase() === cat.toLowerCase()
                ).length;
                if (count === 0) return null;
                return (
                  <span
                    key={cat}
                    className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-stone-50 px-3 py-1 text-xs font-semibold text-stone-800"
                  >
                    {cat} ({count})
                    <button
                      type="button"
                      title={`Delete entire '${cat}' category`}
                      onClick={async () => {
                        if (
                          !confirm(
                            `Delete category "${cat}" and all ${count} item(s) inside it?`
                          )
                        )
                          return;
                        try {
                          await apiDeleteCategory(cat);
                          window.location.reload();
                        } catch (err: any) {
                          alert(err.message || 'Failed to delete category');
                        }
                      }}
                      className="rounded-full p-0.5 text-stone-400 transition hover:bg-red-100 hover:text-red-600 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </span>
                );
              })}
            </div>
          )}

          <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white">
            <ul className="divide-y divide-stone-100">
              {menuItems.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-center gap-3">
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

                  <div className="flex shrink-0 items-center justify-end gap-2">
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

      {/* TAB 4: SALES ANALYSIS */}
      {activeTab === 'sales' && <SalesAnalysis />}

      {/* BILL PREVIEW & SPLIT-BY-GUEST MODAL */}
      {billModalTableNumber !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => {
              setBillModalTableNumber(null);
              setBillModalAlertId(null);
            }}
            className="fixed inset-0 bg-stone-900/60 backdrop-blur-xs"
          />

          <div className="relative z-10 w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div>
                <h3 className="text-lg font-bold text-stone-900">
                  Table {billModalTableNumber} — Unpaid Bill
                </h3>
                <p className="text-xs text-stone-500">
                  Only unpaid orders since last closed bill are included.
                </p>
              </div>
              <button
                onClick={() => {
                  setBillModalTableNumber(null);
                  setBillModalAlertId(null);
                }}
                className="rounded-full p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {billModalUnpaidOrders.length === 0 ? (
              <div className="py-10 text-center">
                <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-600" />
                <p className="mt-2 text-sm font-bold text-stone-800">
                  No unpaid orders for Table {billModalTableNumber}
                </p>
                <p className="mt-1 text-xs text-stone-500">
                  All previous orders on this table are already marked as paid.
                </p>
              </div>
            ) : (
              <>
                <div className="mt-4">
                  <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-stone-500">
                    Select Guest (Split Bill)
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedBillGuest('ALL')}
                      className={`rounded-full px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                        selectedBillGuest === 'ALL'
                          ? 'bg-stone-900 text-white'
                          : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                      }`}
                    >
                      All Unpaid (₹
                      {billModalUnpaidOrders.reduce((s, o) => s + o.total, 0)})
                    </button>
                    {billModalGuests.map(({ guest, amt }) => (
                      <button
                        key={guest}
                        type="button"
                        onClick={() => setSelectedBillGuest(guest)}
                        className={`rounded-full px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                          selectedBillGuest === guest
                            ? 'bg-emerald-700 text-white'
                            : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                        }`}
                      >
                        {guest} (₹{amt})
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mt-4 max-h-52 overflow-y-auto rounded-2xl border border-stone-200 bg-stone-50 p-4">
                  <p className="mb-2 text-[11px] font-semibold text-stone-500">
                    Orders: {billModalSelectedOrders.map((o) => o.tokenNumber).join(', ')}
                  </p>
                  <ul className="space-y-1.5 text-xs">
                    {billModalMergedItems.map((item) => (
                      <li
                        key={`${item.name}-${item.price}`}
                        className="flex items-center justify-between text-stone-800"
                      >
                        <span>
                          <b>{item.qty}×</b> {item.name}
                        </span>
                        <span className="font-semibold">
                          ₹{item.qty * item.price}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-3 space-y-1 border-t border-stone-200 pt-2.5 text-xs">
                    <div className="flex justify-between text-stone-500">
                      <span>Subtotal</span>
                      <span>₹{billModalSubtotal}</span>
                    </div>
                    <div className="flex justify-between text-stone-500">
                      <span>GST (5%)</span>
                      <span>₹{billModalGst}</span>
                    </div>
                    <div className="flex justify-between pt-1 text-sm font-extrabold text-emerald-800">
                      <span>Grand Total</span>
                      <span>₹{billModalGrandTotal}</span>
                    </div>
                  </div>
                </div>

                <div className="mt-5 flex gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      printCustomerBillHTML(
                        billModalTableNumber,
                        selectedBillGuest === 'ALL'
                          ? `Table ${billModalTableNumber} Guests`
                          : selectedBillGuest,
                        billModalSelectedOrders
                      )
                    }
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-stone-300 bg-white py-2.5 text-xs font-bold text-stone-800 hover:bg-stone-100 cursor-pointer"
                  >
                    <Printer className="h-4 w-4" />
                    Print 80mm Bill
                  </button>
                  <button
                    type="button"
                    disabled={isClosingBill}
                    onClick={handleMarkBillPaid}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 py-2.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {isClosingBill ? 'Closing...' : 'Mark Paid'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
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
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 outline-none focus:border-amber-700"
                  >
                    {allCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                    <option value="__other__">+ Other (Create New Category)</option>
                  </select>
                </div>
              </div>

              {category === '__other__' && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-amber-800">
                    New Category Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={customCategory}
                    onChange={(e) => setCustomCategory(e.target.value)}
                    placeholder="e.g. Toasty, Cold Drink, Burgers..."
                    className="w-full rounded-xl border border-amber-400 bg-amber-50/40 px-3 py-2 text-sm text-stone-900 outline-none focus:border-amber-700"
                  />
                </div>
              )}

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