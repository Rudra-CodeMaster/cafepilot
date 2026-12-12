import { useEffect, useState } from 'react';

export function SplashScreen() {
  const [phase, setPhase] = useState<'playing' | 'exiting' | 'done'>(() =>
    window.location.hash === '#admin' ? 'done' : 'playing'
  );

  useEffect(() => {
    if (phase === 'done') return;

    const exitTimer = window.setTimeout(() => {
      setPhase('exiting');
    }, 2750);

    const doneTimer = window.setTimeout(() => {
      setPhase('done');
    }, 3450);

    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(doneTimer);
    };
  }, [phase]);

  if (phase === 'done') return null;

  const handleSkip = () => {
    setPhase('exiting');
    window.setTimeout(() => setPhase('done'), 650);
  };

  return (
    <div
      onClick={handleSkip}
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-[#FAF7F2] px-6 text-center select-none cursor-pointer transition-all duration-700 ease-in-out ${
        phase === 'exiting'
          ? '-translate-y-full rounded-b-[48px] opacity-0 shadow-2xl pointer-events-none'
          : 'translate-y-0 rounded-none opacity-100'
      }`}
    >
      {/* Subtle Warm Cafe Glow */}
      <div className="pointer-events-none absolute h-80 w-80 rounded-full bg-[#D97A23]/15 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-20 h-72 w-72 rounded-full bg-[#3B2110]/10 blur-3xl" />

      {/* Main Animated Scene */}
      <div className="relative flex flex-col items-center">
        {/* Custom CafePilot QR Coffee Cup SVG */}
        <div className="cp-cup-sip relative z-20">
          <svg
            viewBox="0 0 260 215"
            className="h-44 w-52 sm:h-52 sm:w-60 drop-shadow-md"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            {/* Caramel Steam Wisps */}
            <path
              className="cp-steam-1"
              d="M114 66C106 50 124 38 117 18C129 30 126 48 114 66Z"
              fill="#D97A23"
            />
            <path
              className="cp-steam-2"
              d="M134 62C128 45 147 32 138 10C153 24 148 44 134 62Z"
              fill="#D97A23"
            />

            {/* Cup Handle */}
            <path
              d="M168 88H182C195 88 203 97 203 110C203 124 193 134 178 134H162"
              stroke="#3B2110"
              strokeWidth="10"
              strokeLinecap="round"
            />

            {/* Cup Body */}
            <path
              d="M84 82C84 78.6863 86.6863 76 90 76H166C169.314 76 172 78.6863 172 82V112C172 142 152 162 128 162C104 162 84 142 84 112V82Z"
              fill="#FAF7F2"
              stroke="#3B2110"
              strokeWidth="8"
            />

            {/* QR Pattern Inside Cup */}
            <g fill="#3B2110">
              {/* Top-left finder */}
              <rect x="103" y="92" width="16" height="16" rx="2" stroke="#3B2110" strokeWidth="3.5" fill="none" />
              <rect x="108.5" y="97.5" width="5" height="5" />
              {/* Top-right finder */}
              <rect x="137" y="92" width="16" height="16" rx="2" stroke="#3B2110" strokeWidth="3.5" fill="none" />
              <rect x="142.5" y="97.5" width="5" height="5" />
              {/* Bottom-left finder */}
              <rect x="103" y="124" width="16" height="16" rx="2" stroke="#3B2110" strokeWidth="3.5" fill="none" />
              <rect x="108.5" y="129.5" width="5" height="5" />
              {/* QR Data Dots */}
              <rect x="126" y="92" width="4" height="6" rx="1" />
              <rect x="126" y="103" width="4" height="5" rx="1" />
              <rect x="103" y="114" width="6" height="4" rx="1" />
              <rect x="114" y="114" width="10" height="4" rx="1" />
              <rect x="128" y="114" width="6" height="8" rx="1" />
              <rect x="139" y="114" width="5" height="4" rx="1" />
              <rect x="149" y="114" width="4" height="8" rx="1" />
              <rect x="125" y="126" width="8" height="4" rx="1" />
              <rect x="137" y="125" width="4" height="9" rx="1" />
              <rect x="145" y="128" width="8" height="4" rx="1" />
              <rect x="125" y="135" width="5" height="6" rx="1" />
              <rect x="134" y="137" width="10" height="4" rx="1" />
            </g>

            {/* Saucer */}
            <path
              d="M84 176C112 169 152 169 178 175C162 185 112 187 84 176Z"
              fill="#3B2110"
            />

            {/* Caramel Orbital Swoosh */}
            <path
              className="cp-orbit"
              d="M78 118C52 134 48 156 76 164C112 174 186 152 212 122C232 99 216 74 182 76C205 80 214 98 196 118C172 144 108 162 82 154C64 148 64 134 78 118Z"
              fill="#D97A23"
            />
          </svg>
        </div>

        {/* Sipping Straw & Coffee Droplets Connecting Cup to CafePilot */}
        <div className="relative z-10 -mt-5 h-12 w-12 flex items-center justify-center">
          <div className="cp-straw h-14 w-2 rounded-full bg-gradient-to-b from-[#3B2110] via-[#D97A23] to-[#D97A23] shadow-sm" />
          <span className="cp-drop-1 absolute h-2.5 w-2.5 rounded-full bg-[#3B2110]" />
          <span className="cp-drop-2 absolute h-2 w-2 rounded-full bg-[#D97A23]" />
        </div>

        {/* Two-Tone CafePilot Wordmark Taking the Sip */}
        <div className="cp-wordmark-sip relative z-20 -mt-1">
          <h1 className="text-5xl font-extrabold tracking-tight sm:text-6xl">
            <span className="text-[#3B2110]">Cafe</span>
            <span className="text-[#D97A23]">Pilot</span>
          </h1>
        </div>

        {/* Playful Sip Reaction Badge */}
        <div className="cp-badge-pop mt-3 inline-flex items-center gap-1.5 rounded-full border border-[#D97A23]/30 bg-white/90 px-3.5 py-1 text-xs font-semibold text-[#3B2110] shadow-sm">
          <span className="inline-block h-2 w-2 rounded-full bg-[#D97A23] animate-ping" />
          <span>Freshly brewed &amp; ready to order</span>
        </div>

        {/* Warm Progress Bar */}
        <div className="mt-7 h-1.5 w-44 overflow-hidden rounded-full bg-[#3B2110]/10">
          <div className="cp-progress h-full rounded-full bg-gradient-to-r from-[#3B2110] to-[#D97A23]" />
        </div>

        <p className="mt-3 text-[11px] font-medium text-[#3B2110]/55">
          Opening menu card... (Tap anywhere to skip)
        </p>
      </div>
    </div>
  );
}