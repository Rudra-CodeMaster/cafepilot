import { Plus, Star } from 'lucide-react';
import type { MenuItem } from '../types/menu';

interface MenuCardProps {
  item: MenuItem;
  onAddToCart?: (item: MenuItem) => void;
}

export default function MenuCard({ item, onAddToCart }: MenuCardProps) {
  return (
    <div className="group flex flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm transition hover:shadow-md">
      {/* Item Image */}
      <div className="relative h-44 w-full overflow-hidden bg-stone-100">
        <img
          src={item.image}
          alt={item.name}
          className={`h-full w-full object-cover transition duration-300 group-hover:scale-105 ${
            !item.inStock ? 'grayscale opacity-60' : ''
          }`}
        />

        {/* Bestseller Badge */}
        {item.isBestseller && item.inStock && (
          <span className="absolute left-3 top-3 flex items-center gap-1 rounded-full bg-amber-500 px-2.5 py-1 text-xs font-semibold text-stone-950 shadow-sm">
            <Star className="h-3 w-3 fill-stone-950" />
            Bestseller
          </span>
        )}

        {/* Out of Stock Badge */}
        {!item.inStock && (
          <span className="absolute inset-0 flex items-center justify-center bg-stone-900/40">
            <span className="rounded-full bg-white px-3 py-1 text-xs font-bold uppercase tracking-wider text-stone-800">
              Out of Stock
            </span>
          </span>
        )}
      </div>

      {/* Item Details */}
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            {/* Veg Indicator */}
            <span
              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border ${
                item.isVeg ? 'border-emerald-600' : 'border-red-600'
              }`}
              title={item.isVeg ? 'Veg' : 'Non-Veg'}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  item.isVeg ? 'bg-emerald-600' : 'bg-red-600'
                }`}
              />
            </span>
            <h3 className="font-semibold text-stone-900 leading-snug">
              {item.name}
            </h3>
          </div>
        </div>

        <p className="mt-1.5 line-clamp-2 text-xs text-stone-500 leading-relaxed">
          {item.description}
        </p>

        {/* Price & Add Button */}
        <div className="mt-auto flex items-center justify-between pt-4">
          <span className="text-base font-bold text-stone-900">
            ₹{item.price}
          </span>

          <button
            disabled={!item.inStock}
            onClick={() => onAddToCart?.(item)}
            className={`flex items-center gap-1 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              item.inStock
                ? 'bg-amber-700 text-white hover:bg-amber-800 active:scale-95 cursor-pointer'
                : 'bg-stone-200 text-stone-400 cursor-not-allowed'
            }`}
          >
            <Plus className="h-3.5 w-3.5" />
            Add
          </button>
        </div>
      </div>
    </div>
  );
}