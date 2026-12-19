import type { CartItem, MenuItem, Order, OrderStatus } from '../types/menu';
import { MENU_ITEMS as localMenuData } from '../data/menuData';

export const API_BASE = 'http://127.0.0.1:8000';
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
  Ready: 'preparing',
  Served: 'completed',
};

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
      isBestseller: match?.isBestseller,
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

// ---------- ORDERS ----------
export async function apiPlaceOrder(
  qrToken: string,
  cartItems: CartItem[],
  customerName: string
) {
  const res = await fetch(`${API_BASE}/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      qr_token: qrToken,
      customer_name: customerName,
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

export async function apiFetchOrders(): Promise<Order[]> {
  const res = await fetch(`${API_BASE}/orders`, {
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error('Failed to fetch orders');
  const rows = await res.json();

  return rows.map((row: any) => {
    const subtotal = row.total_amount;
    const gst = Math.round(subtotal * 0.05);
    return {
      id: String(row.order_id),
      tokenNumber: `#CP-${100 + Number(row.order_id)}`,
      customerName: row.customer_name || 'Guest',
      tableNumber: `Table ${row.table_number}`,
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
      total: subtotal + gst,
      status: STATUS_TO_FRONTEND[row.status] ?? 'Pending',
      createdAt: new Date(row.created_at).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      }),
    } as Order;
  });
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

// ---------- ANALYTICS ----------
export async function apiFetchAnalytics() {
  const res = await fetch(`${API_BASE}/analytics`, {
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error('Failed to fetch analytics');
  return res.json();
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