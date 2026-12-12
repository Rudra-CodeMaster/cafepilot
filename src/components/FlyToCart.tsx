import { useCallback, useEffect, useRef, useState } from 'react';

export interface FlyTrigger {
  id: number;
  name: string;
}

interface FlyBubble {
  id: number;
  name: string;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
}

interface CartPop {
  id: number;
  x: number;
  y: number;
}

function getCartTarget(): HTMLElement | null {
  const explicit = document.querySelector<HTMLElement>('[data-cart-button]');
  if (explicit) return explicit;

  const navButtons = Array.from(
    document.querySelectorAll<HTMLElement>('header button, nav button')
  );
  return navButtons.length > 0 ? navButtons[navButtons.length - 1] : null;
}

function FlyingPill({
  bubble,
  onLand,
  onComplete,
}: {
  bubble: FlyBubble;
  onLand: (x: number, y: number) => void;
  onComplete: (id: number) => void;
}) {
  const pillRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = pillRef.current;
    if (!el) return;

    const dx = bubble.endX - bubble.startX;
    const dy = bubble.endY - bubble.startY;

    const animation = el.animate(
      [
        {
          transform: 'translate(-50%, -50%) scale(0.55) rotate(-10deg)',
          opacity: 0,
          offset: 0,
        },
        {
          transform: 'translate(-50%, calc(-50% - 28px)) scale(1.12) rotate(6deg)',
          opacity: 1,
          offset: 0.22,
        },
        {
          transform: `translate(calc(-50% + ${dx * 0.78}px), calc(-50% + ${dy * 0.78 - 20}px)) scale(0.88) rotate(-6deg)`,
          opacity: 1,
          offset: 0.74,
        },
        {
          transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.25) rotate(12deg)`,
          opacity: 0.15,
          offset: 1,
        },
      ],
      {
        duration: 720,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        fill: 'forwards',
      }
    );

    const landTimer = window.setTimeout(() => {
      onLand(bubble.endX, bubble.endY);
    }, 640);

    const doneTimer = window.setTimeout(() => {
      onComplete(bubble.id);
    }, 740);

    return () => {
      animation.cancel();
      window.clearTimeout(landTimer);
      window.clearTimeout(doneTimer);
    };
  }, [bubble, onComplete, onLand]);

  return (
    <div
      ref={pillRef}
      style={{ left: bubble.startX, top: bubble.startY }}
      className="pointer-events-none fixed z-50 flex items-center gap-1.5 rounded-full border-2 border-[#D97A23] bg-[#FAF7F2] px-3 py-1.5 shadow-lg shadow-[#3B2110]/20"
    >
      {/* Cute Smiling Mini Coffee Cup */}
      <svg
        viewBox="0 0 36 36"
        className="h-5 w-5 shrink-0"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M25 14H27.5C29.4 14 31 15.6 31 17.5C31 19.4 29.4 21 27.5 21H25"
          stroke="#3B2110"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <path
          d="M8 11H25V20C25 24.4 21.4 28 17 28H16C11.6 28 8 24.4 8 20V11Z"
          fill="#D97A23"
          stroke="#3B2110"
          strokeWidth="2.2"
        />
        {/* Cute Happy Eyes */}
        <path
          d="M12.2 17.5C12.7 16.5 13.8 16.5 14.3 17.5"
          stroke="#3B2110"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <path
          d="M18.7 17.5C19.2 16.5 20.3 16.5 20.8 17.5"
          stroke="#3B2110"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        {/* Rosy Cheeks */}
        <circle cx="11.5" cy="19.8" r="1.2" fill="#FDA4AF" />
        <circle cx="21.5" cy="19.8" r="1.2" fill="#FDA4AF" />
        {/* Cute Smile */}
        <path
          d="M14.8 20.2C15.6 21.4 17.4 21.4 18.2 20.2"
          stroke="#3B2110"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        {/* Little Steam */}
        <path
          d="M14 7.5C13.5 6 14.8 5 14.3 3.5"
          stroke="#D97A23"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <path
          d="M19 7.5C18.5 6 19.8 5 19.3 3.5"
          stroke="#D97A23"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>

      <span className="max-w-[105px] truncate text-xs font-extrabold text-[#3B2110]">
        {bubble.name}
      </span>

      <span className="rounded-full bg-[#D97A23] px-1.5 py-0.5 text-[10px] font-black text-white">
        +1
      </span>
    </div>
  );
}

export function FlyToCart({ trigger }: { trigger: FlyTrigger | null }) {
  const [bubbles, setBubbles] = useState<FlyBubble[]>([]);
  const [pops, setPops] = useState<CartPop[]>([]);
  const lastPointerRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const capturePointer = (e: PointerEvent) => {
      lastPointerRef.current = { x: e.clientX, y: e.clientY };
    };

    window.addEventListener('pointerdown', capturePointer, true);
    return () => window.removeEventListener('pointerdown', capturePointer, true);
  }, []);

  useEffect(() => {
    if (!trigger) return;

    const startX = lastPointerRef.current?.x ?? window.innerWidth / 2;
    const startY = lastPointerRef.current?.y ?? window.innerHeight / 2;

    const cartEl = getCartTarget();
    let endX = window.innerWidth - 40;
    let endY = 28;

    if (cartEl) {
      const rect = cartEl.getBoundingClientRect();
      endX = rect.left + rect.width / 2;
      endY = rect.top + rect.height / 2;
    }

    setBubbles((prev) => [
      ...prev,
      {
        id: trigger.id,
        name: trigger.name,
        startX,
        startY,
        endX,
        endY,
      },
    ]);
  }, [trigger]);

  const handleLand = useCallback((x: number, y: number) => {
    const cartEl = getCartTarget();
    if (cartEl) {
      cartEl.classList.remove('cp-cart-jelly');
      void cartEl.offsetWidth;
      cartEl.classList.add('cp-cart-jelly');
    }

    const popId = Date.now() + Math.random();
    setPops((prev) => [...prev, { id: popId, x, y }]);
    window.setTimeout(() => {
      setPops((prev) => prev.filter((p) => p.id !== popId));
    }, 720);
  }, []);

  const handleComplete = useCallback((id: number) => {
    setBubbles((prev) => prev.filter((b) => b.id !== id));
  }, []);

  return (
    <>
      {bubbles.map((bubble) => (
        <FlyingPill
          key={bubble.id}
          bubble={bubble}
          onLand={handleLand}
          onComplete={handleComplete}
        />
      ))}

      {pops.map((pop) => (
        <div
          key={pop.id}
          style={{ left: pop.x, top: pop.y }}
          className="cp-cart-plus pointer-events-none fixed z-50 rounded-full bg-[#3B2110] px-2 py-0.5 text-[11px] font-extrabold text-amber-200 shadow-md"
        >
          +1 ✨
        </div>
      ))}
    </>
  );
}