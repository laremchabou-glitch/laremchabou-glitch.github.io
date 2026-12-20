import { useId } from 'react';

/** AM Operations logo: the A drawn as a drilling derrick with a beacon, then the M, on a horizon. */
export function Logo({ size = 32, className = '' }: { size?: number; className?: string }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg className={'logo-svg ' + className} width={size} height={size} viewBox="0 0 512 512" role="img" aria-label="AM Operations">
      <defs>
        <linearGradient id={'g' + id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#0b1530" />
          <stop offset="1" stopColor="#1e40af" />
        </linearGradient>
      </defs>
      <rect width="512" height="512" rx="112" fill={`url(#g${id})`} />
      <path d="M104 398 H408" stroke="#60a5fa" strokeWidth="12" strokeLinecap="round" opacity=".6" />
      <path d="M100 360 L164 162 L228 360" fill="none" stroke="#fff" strokeWidth="34" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M130 292 H198" stroke="#fff" strokeWidth="24" strokeLinecap="round" />
      <path d="M284 360 V170 L348 278 L412 170 V360" fill="none" stroke="#fff" strokeWidth="34" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="164" cy="112" r="20" fill="#f59e0b" />
    </svg>
  );
}
