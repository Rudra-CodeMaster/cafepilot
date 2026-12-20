import { useState } from 'react';
import {
  BellRing,
  ClipboardList,
  Coffee,
  LogOut,
  Receipt,
  ShoppingBag,
  X,
} from 'lucide-react';

interface NavbarProps {
  cartCount: number;
  activeOrdersCount: number;
  isAdminView: boolean;
  onCartClick: () => void;
  onTrackClick: () => void;
  onExitAdmin: () => void;
  onServiceAlert?: (alertType: 'waiter' | 'bill') => Promise<void>;
}

export default function Navbar({
  cartCount,
  activeOrdersCount,
  isAdminView,
  onCartClick,
  onTrackClick,
  onExitAdmin,
  onServiceAlert,
}: NavbarProps) {
  const [isAlertModalOpen, setIsAlertModalOpen] = useState(false);
  const [sendingType, setSendingType] = useState<'waiter' | 'bill' | null>(null);
  const [alertFeedback, setAlertFeedback] = useState('');

  const handleSendAlert = async (type: 'waiter' | 'bill') => {
    if (!onServiceAlert) return;
    setSendingType(type);
    setAlertFeedback('');
    try {
      await onServiceAlert(type);
      setAlertFeedback(
        type === 'waiter'
          ? 'Waiter has been notified! Coming to your table shortly.'
          : 'Bill request sent! Staff will bring your bill shortly.'
      );
      setTimeout(() => {
        setIsAlertModalOpen(false);
        setAlertFeedback('');
      }, 1800);
    } catch (err: any) {
      setAlertFeedback(err.message || 'Could not send request. Please try again.');
    } finally {
      setSendingType(null);
    }
  };

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-stone-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex w-full max-w-[1440px] items-center justify-between px-4 py-3.5 sm:px-6 lg:px-10">
          {/* Brand */}
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-700 text-white shadow-xs">
              <Coffee className="h-5 w-5" />
            </div>
            <div>
              <p className="text-base font-extrabold leading-tight text-stone-900">
                CafePilot
              </p>
              <p className="text-[11px] font-medium text-stone-500">
                {isAdminView ? 'Manager Portal' : 'Smart Cafe Ordering'}
              </p>
            </div>
          </div>

          {/* Actions */}
          {isAdminView ? (
            <button
              onClick={onExitAdmin}
              className="flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-bold text-stone-700 transition hover:bg-stone-100 cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              Exit Manager
            </button>
          ) : (
            <div className="flex items-center gap-2">
              {onServiceAlert && (
                <button
                  onClick={() => setIsAlertModalOpen(true)}
                  className="flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900 transition hover:bg-amber-100 cursor-pointer"
                >
                  <BellRing className="h-4 w-4 text-amber-700" />
                  <span className="hidden sm:inline">Call Waiter</span>
                </button>
              )}

              <button
                onClick={onTrackClick}
                className="relative flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-bold text-stone-800 transition hover:bg-stone-100 cursor-pointer"
              >
                <ClipboardList className="h-4 w-4 text-amber-700" />
                <span className="hidden sm:inline">Track Order</span>
                {activeOrdersCount > 0 && (
                  <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-600 px-1 text-[10px] font-extrabold text-white">
                    {activeOrdersCount}
                  </span>
                )}
              </button>

              <button
                onClick={onCartClick}
                className="flex items-center gap-2 rounded-xl bg-stone-900 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-stone-800 cursor-pointer"
              >
                <ShoppingBag className="h-4 w-4" />
                <span>Cart</span>
                {cartCount > 0 && (
                  <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-400 px-1.5 text-[11px] font-extrabold text-stone-950">
                    {cartCount}
                  </span>
                )}
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Call Waiter / Request Bill Modal */}
      {isAlertModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => setIsAlertModalOpen(false)}
            className="fixed inset-0 bg-stone-900/60 backdrop-blur-xs"
          />

          <div className="relative z-10 w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <h3 className="text-base font-bold text-stone-900">
                Table Assistance
              </h3>
              <button
                onClick={() => setIsAlertModalOpen(false)}
                className="rounded-full p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="mt-3 text-xs text-stone-500">
              Send an instant ping to the CafePilot manager &amp; staff for your table.
            </p>

            <div className="mt-4 grid grid-cols-1 gap-2.5">
              <button
                type="button"
                disabled={sendingType !== null}
                onClick={() => handleSendAlert('waiter')}
                className="flex items-center justify-center gap-2 rounded-2xl bg-amber-700 py-3 text-sm font-bold text-white shadow-xs transition hover:bg-amber-800 disabled:opacity-50 cursor-pointer"
              >
                <BellRing className="h-4 w-4" />
                {sendingType === 'waiter' ? 'Calling...' : 'Call Waiter'}
              </button>

              <button
                type="button"
                disabled={sendingType !== null}
                onClick={() => handleSendAlert('bill')}
                className="flex items-center justify-center gap-2 rounded-2xl border border-stone-300 bg-white py-3 text-sm font-bold text-stone-800 transition hover:bg-stone-100 disabled:opacity-50 cursor-pointer"
              >
                <Receipt className="h-4 w-4 text-emerald-700" />
                {sendingType === 'bill' ? 'Requesting...' : 'Request Bill'}
              </button>
            </div>

            {alertFeedback && (
              <p className="mt-4 rounded-xl bg-emerald-50 px-3 py-2 text-center text-xs font-semibold text-emerald-800">
                {alertFeedback}
              </p>
            )}
          </div>
        </div>
      )}
    </>
  );
}