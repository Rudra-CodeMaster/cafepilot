import { useState } from 'react';
import { Search, Sparkles } from 'lucide-react';
import { MENU_CATEGORIES, MENU_ITEMS } from '../data/menuData';
import type { MenuCategory, MenuItem } from '../types/menu';
import MenuCard from '../components/MenuCard';

interface MenuPageProps {
  onAddToCart?: (item: MenuItem) => void;
}

export default function MenuPage({ onAddToCart }: MenuPageProps) {
  const [selectedCategory, setSelectedCategory] = useState<MenuCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredItems = MENU_ITEMS.filter((item) => {
    const matchesCategory =
      selectedCategory === 'All' || item.category === selectedCategory;
    const matchesSearch =
      item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.description.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      {/* Hero Banner */}
      <section className="rounded-3xl bg-gradient-to-r from-stone-900 via-stone-800 to-amber-950 p-6 text-white shadow-md sm:p-8">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 px-3 py-1 text-xs font-medium text-amber-300">
          <Sparkles className="h-3.5 w-3.5" />
          Freshly Brewed Everyday
        </div>
        <h2 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">
          Crafted Coffee &amp; Warm Bites
        </h2>
        <p className="mt-1.5 max-w-xl text-sm text-stone-300">
          Explore our handcrafted espresso blends, slow-steeped cold brews, and freshly baked snacks. Order right from your table.
        </p>
      </section>

      {/* Search & Category Filter */}
      <section className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        {/* Category Pills */}
        <div className="flex gap-2 overflow-x-auto pb-1">
          {MENU_CATEGORIES.map((category) => {
            const isActive = selectedCategory === category;
            return (
              <button
                key={category}
                onClick={() => setSelectedCategory(category)}
                className={`shrink-0 rounded-full px-4 py-2 text-sm font-medium transition cursor-pointer ${
                  isActive
                    ? 'bg-amber-700 text-white shadow-sm'
                    : 'border border-stone-200 bg-white text-stone-600 hover:bg-stone-100'
                }`}
              >
                {category}
              </button>
            );
          })}
        </div>

        {/* Search Input */}
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search coffee, snacks..."
            className="w-full rounded-full border border-stone-200 bg-white py-2 pl-10 pr-4 text-sm text-stone-800 placeholder:text-stone-400 focus:border-amber-600 focus:outline-none"
          />
        </div>
      </section>

      {/* Menu Grid */}
      <section className="mt-6">
        {filteredItems.length > 0 ? (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filteredItems.map((item) => (
              <MenuCard key={item.id} item={item} onAddToCart={onAddToCart} />
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white py-14 text-center">
            <p className="text-sm font-medium text-stone-600">
              No items found matching "{searchQuery}".
            </p>
            <button
              onClick={() => {
                setSelectedCategory('All');
                setSearchQuery('');
              }}
              className="mt-3 text-xs font-semibold text-amber-700 hover:underline cursor-pointer"
            >
              Reset filters
            </button>
          </div>
        )}
      </section>
    </main>
  );
}