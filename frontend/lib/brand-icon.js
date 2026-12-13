// Square app icon (used for favicon, Apple icon and PWA icons)
export function BrandIcon({ size }) {
  const box = Math.round(size * 0.5);
  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#121213' }}>
      <svg width={box} height={box} viewBox="0 0 34 34">
        <rect x="1" y="1" width="32" height="32" rx="8" fill="#ff3401" />
        <path d="M9 13.5 17 9l8 4.5v8L17 26l-8-4.5z" fill="#fff" />
        <path d="M9 13.5 17 18l8-4.5M17 18v8" stroke="#ff3401" strokeWidth="1.6" fill="none" />
      </svg>
    </div>
  );
}
