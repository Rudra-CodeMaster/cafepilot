import { ClipboardList, Coffee, LogOut, ShoppingBag } from 'lucide-react';

interface NavbarProps {
  cartCount: number;
  activeOrdersCount: number;
  isAdminView: boolean;
  onCartClick: () => void;
  onTrackClick: () => void;
  onExitAdmin: () => void;
}

export default function Navbar({
  cartCount,
  activeOrdersCount,
  isAdminView,
  onCartClick,
  onTrackClick,
  onExitAdmin,
}: NavbarProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-stone-200 bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        {/* Brand Logo */}
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-700 text-white shadow-xs">
            <Coffee className="h-5 w-5" />
          </div>
          <div>
            <span className="block text-lg font-extrabold tracking-tight text-stone-900">
              CafePilot
            </span>
            <span className="block text-[11px] font-medium text-stone-500 -mt-1">
              {isAdminView ? 'Manager Portal' : 'Smart Cafe Ordering'}
            </span>
          </div>
        </div>

        {/* Right Controls */}
        {isAdminView ? (
          <button
            onClick={onExitAdmin}
            className="flex items-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-100 cursor-pointer"
          >
            <LogOut className="h-4 w-4 text-amber-700" />
            <span>Exit Manager</span>
          </button>
        ) : (
          <div className="flex items-center gap-2">
            {/* Track Order Button */}
            <button
              onClick={onTrackClick}
              className="relative flex items-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2 text-xs font-semibold text-stone-800 transition hover:bg-stone-100 cursor-pointer"
            >
              <ClipboardList className="h-4 w-4 text-amber-700" />
              <span>Track Order</span>
              {activeOrdersCount > 0 && (
                <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-700 px-1.5 text-[10px] font-bold text-white">
                  {activeOrdersCount}
                </span>
              )}
            </button>

            {/* Cart Button */}
            <button
              onClick={onCartClick}
              className="relative flex items-center gap-2 rounded-xl bg-stone-900 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-stone-800 cursor-pointer"
            >
              <ShoppingBag className="h-4 w-4" />
              <span className="hidden sm:inline">Cart</span>
              {cartCount > 0 && (
                <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-500 px-1.5 text-xs font-bold text-stone-950">
                  {cartCount}
                </span>
              )}
            </button>
          </div>
        )}
      </div>
    </header>
  );
}