'use client';

export const Logo = () => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="48"
      height="48"
      viewBox="0 0 60 60"
      fill="none"
      aria-label="SOCIA"
      className="mt-[8px] min-w-[44px] min-h-[44px] w-[44px] h-[44px] md:min-w-[48px] md:min-h-[48px] md:w-[48px] md:h-[48px]"
    >
      <defs>
        <linearGradient
          id="socia-mark-bg"
          x1="4"
          y1="4"
          x2="56"
          y2="56"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#1D4ED8" />
          <stop offset="55%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#0EA5E9" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="56" height="56" rx="16" fill="url(#socia-mark-bg)" />
      <rect
        x="2.75"
        y="2.75"
        width="54.5"
        height="54.5"
        rx="15.25"
        stroke="white"
        strokeOpacity="0.18"
        strokeWidth="1.5"
      />
      {/* Upper converging arc */}
      <path
        d="M41.5 19.5C39.2 15.6 34.7 13.5 29.4 13.5C21.8 13.5 16.5 17.8 16.5 23.4C16.5 29.2 21.4 31.3 29.5 32.7C35.8 33.8 38.2 35.1 38.2 38.1C38.2 41.3 34.9 43.3 29.8 43.3C24.8 43.3 21.1 41.4 18.8 38.1"
        stroke="white"
        strokeWidth="5.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Unified social hub node */}
      <circle cx="42" cy="19.5" r="3.2" fill="#E0F2FE" />
      <circle cx="18.5" cy="38.2" r="3.2" fill="#E0F2FE" />
    </svg>
  );
};
