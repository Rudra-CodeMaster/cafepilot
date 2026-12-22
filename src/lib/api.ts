import type { CartItem, MenuItem, Order, OrderStatus, ServiceAlert } from '../types/menu';
import { MENU_ITEMS as localMenuData } from '../data/menuData';

export const API_BASE = '';
export const DEFAULT_CAFE_ID = 1;

const DEFAULT_IMAGE =
  'https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=600&q=80';

const STATUS_TO_FRONTEND: Record<string, OrderStatus> = {
  pending: 'Pending',
  preparing: 'Preparing',
  ready: 'Ready',
  completed: 'Served',
  served: 'Served',
};

const STATUS_TO_BACKEND: Record<OrderStatus, string> = {
  Pending: 'pending',
  Preparing: 'preparing',
  Ready: 'ready',
  Served: 'completed',
};

export function formatTimeIST(dateStr: string): string {
  if (!dateStr) return '';
  const iso =
    dateStr.includes('T') &&
    !dateStr.endsWith('Z') &&
    !/[+-]\d{2}:\d{2}$/.test(dateStr)
      ? `${dateStr}Z`
      : dateStr;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export type AnalyticsMode = 'day' | 'month' | 'fy' | 'range';

export interface AnalyticsParams {
  mode: AnalyticsMode;
  date?: string;
  year?: number;
  month?: number;
  start_date?: string;
  end_date?: string;
  fy_start_month?: number;
}

export interface AnalyticsResponse {
  period_label: string;
  start_date: string;
  end_date: string;
  today_date: string;
  today_revenue: number;
  today_orders: number;
  today_active_orders: number;
  total_revenue: number;
  total_orders: number;
  average_order_value: number;
  daily_trend: { date: string; revenue: number; orders: number }[];
  best_selling_items: {
    name: string;
    category: string;
    quantity_sold: number;
    revenue: number;
  }[];
  category_revenue: {
    category: string;
    quantity_sold: number;
    revenue: number;
  }[];
  orders: {
    order_id: number;
    date: string;
    time: string;
    table_number: number;
    customer_name: string;
    status: string;
    total_amount: number;
    items_summary: string;
  }[];
}

function buildAnalyticsQuery(params: AnalyticsParams): string {
  const qs = new URLSearchParams();
  qs.set('mode', params.mode);
  if (params.date) qs.set('date', params.date);
  if (params.year !== undefined) qs.set('year', String(params.year));
  if (params.month !== undefined) qs.set('month', String(params.month));
  if (params.start_date) qs.set('start_date', params.start_date);
  if (params.end_date) qs.set('end_date', params.end_date);
  if (params.fy_start_month !== undefined) {
    qs.set('fy_start_month', String(params.fy_start_month));
  }
  return qs.toString();
}

function getToken(): string | null {
  return localStorage.getItem('cafepilot_token');
}

function authHeaders(): HeadersInit {
  const token = getToken();
  return token
    ? { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
    : { 'Content-Type': 'application/json' };
}

export function isManagerLoggedIn(): boolean {
  return Boolean(getToken());
}

export function logoutManager() {
  localStorage.removeItem('cafepilot_token');
  localStorage.removeItem('cafepilot_cafe_id');
}

// ---------- IMAGE UPLOAD ----------
export async function apiUploadImage(file: File): Promise<string> {
  const token = getToken();
  const formData = new FormData();
  formData.append('file', file);

  const res = await fetch(`${API_BASE}/upload-image`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: formData,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to upload image');
  }
  const data = await res.json();
  return data.image_url;
}

// ---------- AUTH ----------
export async function loginManager(email: string, password: string) {
  const form = new URLSearchParams();
  form.append('username', email);
  form.append('password', password);

  const res = await fetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    body: form,
  });
  if (!res.ok) {
    throw new Error('Invalid email or password');
  }
  const data = await res.json();
  localStorage.setItem('cafepilot_token', data.access_token);
  localStorage.setItem('cafepilot_cafe_id', String(data.cafe_id));
  return data;
}

// ---------- MENU ----------
export async function fetchMenu(
  cafeId: number = DEFAULT_CAFE_ID
): Promise<MenuItem[]> {
  const res = await fetch(`${API_BASE}/cafes/${cafeId}/menu`);
  if (!res.ok) throw new Error('Failed to load menu');
  const rows = await res.json();

  return rows.map((row: any) => {
    const match = localMenuData.find(
      (item) => item.name.toLowerCase() === String(row.name).toLowerCase()
    );

    return {
      id: String(row.id),
      name: row.name,
      description: match?.description ?? '',
      price: row.price,
      category: row.category,
      image: row.image_url || match?.image || DEFAULT_IMAGE,
      isVeg: match?.isVeg ?? true,
      isBestseller: Boolean(row.is_bestseller ?? row.isBestseller ?? match?.isBestseller),
      inStock: Boolean(row.is_available),
    };
  });
}

export async function apiAddMenuItem(item: Omit<MenuItem, 'id'>) {
  const res = await fetch(`${API_BASE}/menu`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({
      name: item.name,
      category: item.category,
      price: item.price,
      is_available: item.inStock,
      image_url: item.image || null,
      is_bestseller: Boolean(item.isBestseller),
    }),
  });
  if (!res.ok) throw new Error('Failed to add menu item');
  return res.json();
}

export async function apiUpdateMenuItem(item: MenuItem) {
  const res = await fetch(`${API_BASE}/menu/${item.id}`, {
    method: 'PATCH',
    headers: authHeaders(),
    body: JSON.stringify({
      name: item.name,
      category: item.category,
      price: item.price,
      is_available: item.inStock,
      image_url: item.image || null,
      is_bestseller: Boolean(item.isBestseller),
    }),
  });
  if (!res.ok) throw new Error('Failed to update menu item');
  return res.json();
}

export async function apiToggleMenuStock(itemId: string, inStock: boolean) {
  const res = await fetch(`${API_BASE}/menu/${itemId}`, {
    method: 'PATCH',
    headers: authHeaders(),
    body: JSON.stringify({ is_available: inStock }),
  });
  if (!res.ok) throw new Error('Failed to update stock status');
  return res.json();
}

export async function apiDeleteMenuItem(itemId: string) {
  const res = await fetch(`${API_BASE}/menu/${itemId}`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error('Failed to delete menu item');
  return res.json();
}

export async function apiDeleteCategory(categoryName: string) {
  const res = await fetch(
    `${API_BASE}/menu/category/${encodeURIComponent(categoryName)}`,
    {
      method: 'DELETE',
      headers: authHeaders(),
    }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to delete category');
  }
  return res.json();
}

// ---------- ORDERS ----------
export async function apiPlaceOrder(
  qrToken: string,
  cartItems: CartItem[],
  customerName: string,
  cookingNote: string = ''
) {
  const res = await fetch(`${API_BASE}/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      qr_token: qrToken,
      customer_name: customerName,
      cooking_note: cookingNote.trim() || null,
      items: cartItems.map((ci) => ({
        menu_item_id: Number(ci.id),
        quantity: ci.quantity,
      })),
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to place order');
  }
  return res.json();
}

function mapBackendOrder(row: any): Order {
  const subtotal = row.total_amount;
  const gst = Math.round(subtotal * 0.05);
  return {
    id: String(row.order_id),
    tokenNumber: `#CP-${100 + Number(row.order_id)}`,
    trackingToken: row.tracking_token
      ? `#${row.tracking_token}`
      : `#${100 + Number(row.order_id)}`,
    customerName: row.customer_name || 'Guest',
    tableNumber: `Table ${row.table_number}`,
    cookingNote: row.cooking_note || '',
    isBilled: Boolean(row.is_billed),
    items: (row.items || []).map((i: any, idx: number) => ({
      id: `${row.order_id}-${idx}`,
      name: i.name,
      description: '',
      price: i.unit_price,
      category: 'Hot Beverages',
      image: '',
      isVeg: true,
      inStock: true,
      quantity: i.quantity,
    })),
    subtotal,
    gst,
    total: subtotal,
    status: STATUS_TO_FRONTEND[row.status] ?? 'Pending',
    createdAt: formatTimeIST(row.created_at),
  };
}

export async function apiFetchOrders(
  scope: 'today' | 'all' = 'today'
): Promise<Order[]> {
  const res = await fetch(`${API_BASE}/orders?scope=${scope}`, {
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error('Failed to fetch orders');
  const rows = await res.json();
  return rows.map(mapBackendOrder);
}

export async function apiTrackOrders(
  orderIds: string[],
  token?: string
): Promise<Order[]> {
  const qs = new URLSearchParams();
  if (orderIds.length > 0) qs.set('ids', orderIds.join(','));
  if (token && token.trim()) {
    qs.set('token', token.replace('#', '').trim());
  }
  if (!qs.toString()) return [];

  const res = await fetch(`${API_BASE}/orders/track?${qs.toString()}`);
  if (!res.ok) throw new Error('Failed to track orders');
  const rows = await res.json();
  return rows.map(mapBackendOrder);
}

export async function apiUpdateOrderStatus(orderId: string, status: OrderStatus) {
  const res = await fetch(`${API_BASE}/orders/${orderId}/status`, {
    method: 'PATCH',
    headers: authHeaders(),
    body: JSON.stringify({ status: STATUS_TO_BACKEND[status] }),
  });
  if (!res.ok) throw new Error('Failed to update order status');
  return res.json();
}

export async function apiCloseTableBill(
  tableNumber: number,
  customerName?: string
) {
  const qs = customerName
    ? `?customer_name=${encodeURIComponent(customerName)}`
    : '';
  const res = await fetch(`${API_BASE}/tables/${tableNumber}/close-bill${qs}`, {
    method: 'POST',
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error('Failed to close table bill');
  return res.json();
}

// ---------- SERVICE ALERTS ----------
export async function apiSendServiceAlert(
  qrToken: string,
  alertType: 'waiter' | 'bill'
) {
  const res = await fetch(`${API_BASE}/alerts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ qr_token: qrToken, alert_type: alertType }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Could not send request');
  }
  return res.json();
}

export async function apiFetchServiceAlerts(): Promise<ServiceAlert[]> {
  const res = await fetch(`${API_BASE}/alerts`, { headers: authHeaders() });
  if (!res.ok) return [];
  return res.json();
}

export async function apiDismissServiceAlert(alertId: number) {
  const res = await fetch(`${API_BASE}/alerts/${alertId}`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error('Failed to dismiss alert');
  return res.json();
}

// ---------- ANALYTICS & EXCEL EXPORT ----------
export async function apiFetchAnalytics(
  params: AnalyticsParams = { mode: 'fy', fy_start_month: 4 }
): Promise<AnalyticsResponse> {
  const qs = buildAnalyticsQuery(params);
  const res = await fetch(`${API_BASE}/analytics?${qs}`, {
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error('Failed to fetch analytics');
  return res.json();
}

export async function apiDownloadSalesExcel(params: AnalyticsParams) {
  const qs = buildAnalyticsQuery(params);
  const token = getToken();
  const res = await fetch(`${API_BASE}/analytics/export?${qs}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error('Failed to export Excel report');

  const blob = await res.blob();
  const disposition = res.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="([^"]+)"/);
  const filename = match ? match[1] : 'CafePilot_Sales_Report.xlsx';

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function apiDownloadCustomExcel(
  params: AnalyticsParams,
  columns: string[],
  includeTotal: boolean
) {
  const qs = buildAnalyticsQuery(params);
  const fullQs = `${qs}&columns=${encodeURIComponent(columns.join(','))}&include_total=${includeTotal}`;
  const token = getToken();
  const res = await fetch(`${API_BASE}/analytics/export-custom?${fullQs}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error('Failed to export custom list');

  const blob = await res.blob();
  const disposition = res.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="([^"]+)"/);
  const filename = match ? match[1] : 'CafePilot_Custom_List.xlsx';

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// ---------- TABLES & QR ----------
export async function apiFetchTables() {
  const res = await fetch(`${API_BASE}/tables`, { headers: authHeaders() });
  if (!res.ok) throw new Error('Failed to load tables');
  return res.json();
}

export async function apiCreateTable(tableNumber: number) {
  const res = await fetch(`${API_BASE}/tables`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ table_number: tableNumber }),
  });
  if (!res.ok) throw new Error('Failed to create table');
  return res.json();
}

export async function apiDeleteTable(tableId: number) {
  const res = await fetch(`${API_BASE}/tables/${tableId}`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error('Failed to delete table');
  return res.json();
}

export async function apiValidateQR(qrToken: string) {
  const res = await fetch(`${API_BASE}/tables/validate/${qrToken}`);
  if (!res.ok) throw new Error('Invalid QR code');
  return res.json();
}