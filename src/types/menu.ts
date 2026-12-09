export type MenuCategory = 'All' | 'Coffee' | 'Cold Brew' | 'Snacks' | 'Desserts';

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