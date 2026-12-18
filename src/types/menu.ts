export type MenuCategory =
  | 'All'
  | 'Hot Beverages'
  | 'Cold Coffee & Shakes'
  | 'Quick Bites & Fries'
  | 'Burgers & Sandwiches'
  | 'Pizza & Pasta'
  | 'Desserts & Bakery';

export interface MenuItem {
  id: string;
  name: string;
  description: string;
  price: number;
  category: Exclude<MenuCategory, 'All'>;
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
  tokenNumber: string;
  customerName: string;
  tableNumber: string;
  items: CartItem[];
  subtotal: number;
  gst: number;
  total: number;
  status: OrderStatus;
  createdAt: string;
}