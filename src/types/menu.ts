export type MenuCategory = string;

export interface MenuItem {
  id: string;
  name: string;
  description: string;
  price: number;
  category: string;
  image: string;
  isVeg: boolean;
  isBestseller?: boolean;
  inStock: boolean;
}

export interface CartItem extends MenuItem {
  quantity: number;
}

export type OrderStatus = 'Pending' | 'Preparing' | 'Ready' | 'Served';

export interface Order {
  id: string;
  tokenNumber: string;       // Serial for manager (e.g. #CP-101)
  trackingToken: string;     // Random 3-digit token for customer security (e.g. #482)
  customerName: string;
  tableNumber: string;
  cookingNote?: string;
  isBilled?: boolean;        // false = unpaid/open on table, true = paid/closed
  items: CartItem[];
  subtotal: number;
  gst: number;
  total: number;
  status: OrderStatus;
  createdAt: string;
}

export interface ServiceAlert {
  id: number;
  table_number: number;
  alert_type: 'waiter' | 'bill';
  created_at: string;
}