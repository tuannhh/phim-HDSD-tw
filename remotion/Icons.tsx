import React from 'react';

// Icon nét 24px vẽ tay (không phụ thuộc thư viện), dùng trong thẻ chữ của phim.
type P = { size?: number; color?: string; stroke?: number };
const Svg: React.FC<P & { children: React.ReactNode }> = ({ size = 32, color = 'currentColor', stroke = 2, children }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round">
    {children}
  </svg>
);
export const IconAlert: React.FC<P> = (p) => (
  <Svg {...p}><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" /><path d="M12 9v4M12 17h.01" /></Svg>
);
export const IconShield: React.FC<P> = (p) => (
  <Svg {...p}><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /><circle cx="12" cy="11" r="2" /><path d="M12 13v3" /></Svg>
);
export const IconCheck: React.FC<P> = (p) => <Svg {...p}><path d="M20 6 9 17l-5-5" /></Svg>;
export const IconKey: React.FC<P> = (p) => (
  <Svg {...p}><circle cx="7.5" cy="15.5" r="5.5" /><path d="m21 2-9.6 9.6M15.5 7.5l3 3L22 7l-3-3" /></Svg>
);
export const IconInfo: React.FC<P> = (p) => (
  <Svg {...p}><circle cx="12" cy="12" r="10" /><path d="M12 16v-4M12 8h.01" /></Svg>
);
export const ICON: Record<string, React.FC<P>> = { key: IconKey, shield: IconShield, alert: IconAlert, check: IconCheck, info: IconInfo };
