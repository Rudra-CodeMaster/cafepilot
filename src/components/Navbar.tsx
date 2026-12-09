import { Coffee, ShoppingBag } from 'lucide-react';

interface NavbarProps {
  cartCount?: number;
  onCartClick?: () => void;
}

export default function Navbar({ cartCount = 0, onCartClick }: NavbarProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-stone-200 bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
        {/* Brand Logo & Name */}
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-700 text-white shadow-sm">
            <Coffee className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-stone-900 leading-none">
              CafePilot
            </h1>
            <p className="text-xs text-stone-500 mt-0.5">Freshly Brewed • Table Service</p>
          </div>
        </div>

        {/* Cart Button */}
        <button
          onClick={onCartClick}
          className="relative flex items-center gap-2 rounded-full bg-stone-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-amber-800 active:scale-95 cursor-pointer"
        >
          <ShoppingBag className="h-4 w-4" />
          <span>Cart</span>
          {cartCount > 0 && (
            <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-500 px-1.5 text-xs font-bold text-stone-950">
              {cartCount}
            </span>
          )}
        </button>
      </div>
    </header>
  );
}