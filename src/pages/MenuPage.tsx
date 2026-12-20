import { useMemo, useState } from 'react';
import { Search, Sparkles } from 'lucide-react';
import MenuCard from '../components/MenuCard';
import type { MenuItem } from '../types/menu';

interface MenuPageProps {
  items: MenuItem[];
  onAddToCart: (item: MenuItem) => void;
}

const DEFAULT_CATEGORIES: string[] = [
  'All',
  'Hot Beverages',
  'Cold Coffee & Shakes',
  'Quick Bites & Fries',
  'Burgers & Sandwiches',
  'Pizza & Pasta',
  'Desserts & Bakery',
];

export default function MenuPage({ items, onAddToCart }: MenuPageProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');

  // Automatically includes any custom category added by the manager
  const categories = useMemo(() => {
    const set = new Set<string>(DEFAULT_CATEGORIES);
    items.forEach((item) => {
      if (item.category?.trim()) set.add(item.category.trim());
    });
    return Array.from(set);
  }, [items]);

  const filteredItems = items.filter((item) => {
    const matchesCategory =
      selectedCategory === 'All' || item.category === selectedCategory;
    const matchesSearch =
      item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.description.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  return (
    <main className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-10">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl bg-stone-900 px-6 py-8 text-white shadow-md sm:px-10 sm:py-10">
        <div className="relative z-10 max-w-2xl">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 px-3 py-1 text-xs font-semibold text-amber-300">
            <Sparkles className="h-3.5 w-3.5" />
            Freshly Brewed • Order from Your Table
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-4xl">
            Craft Coffee &amp; Warm Bites, Delivered to Your Table.
          </h1>
          <p className="mt-2 text-sm text-stone-300 sm:text-base">
            Skip the queue. Pick your favorites, enter your table number, and
            relax while we brew.
          </p>
        </div>
      </section>

      {/* Search & Category Filters */}
      <section className="mt-6 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        {/* Category Pills — single clean scrollable row */}
        <div className="flex flex-nowrap gap-2 overflow-x-auto pb-1">
          {categories.map((category) => (
            <button
              key={category}
              onClick={() => setSelectedCategory(category)}
              className={`shrink-0 whitespace-nowrap rounded-full px-4 py-2 text-xs font-semibold transition cursor-pointer ${
                selectedCategory === category
                  ? 'bg-amber-700 text-white shadow-xs'
                  : 'border border-stone-200 bg-white text-stone-700 hover:bg-stone-100'
              }`}
            >
              {category}
            </button>
          ))}
        </div>

        {/* Search Input */}
        <div className="relative w-full shrink-0 lg:w-72">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search coffee, snacks..."
            className="w-full rounded-xl border border-stone-200 bg-white py-2 pl-10 pr-4 text-sm text-stone-900 outline-none transition focus:border-amber-700 focus:ring-2 focus:ring-amber-700/20"
          />
        </div>
      </section>

      {/* Responsive Menu Grid */}
      <section className="mt-6">
        {filteredItems.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-stone-300 bg-white py-16 text-center">
            <p className="text-sm font-semibold text-stone-700">
              No items match your search
            </p>
            <p className="mt-1 text-xs text-stone-500">
              Try clearing the search bar or switching categories.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {filteredItems.map((item) => (
              <MenuCard
                key={item.id}
                item={item}
                onAddToCart={onAddToCart}
              />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}