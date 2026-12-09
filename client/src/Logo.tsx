export default function Logo({ size = 38, text = true }: { size?: number; text?: boolean }) {
  return (
    <span className="logo" aria-label="Pulse">
      <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
        <defs><linearGradient id="pg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#9b6bff" /><stop offset=".55" stopColor="#ff5fa2" /><stop offset="1" stopColor="#c6ff3d" /></linearGradient></defs>
        <rect width="48" height="48" rx="14" fill="url(#pg)" />
        <path className="pulse-line" pathLength={1} d="M7 26h9l4-11 7 22 5-14 2 3h7" fill="none" stroke="#0a0a12" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {text && <span className="logo-t">pulse<b>.</b></span>}
    </span>
  );
}
