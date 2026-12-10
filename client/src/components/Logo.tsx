import { useId } from "react";

// Takxila Connect logo: a bold "T" inside a connection ring with one linked node (people joined into one team).
// Keep this in sync with public/logo.svg and public/favicon.svg.
export function LogoMark({ size = 40 }: { size?: number }) {
  const uid = useId().replace(/:/g, "");
  const bg = `tc-bg-${uid}`, shine = `tc-sh-${uid}`, clip = `tc-cl-${uid}`;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false" style={{ flex: "none" }}>
      <defs>
        <linearGradient id={bg} x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#6d5dfc" /><stop offset="0.55" stopColor="#4338ca" /><stop offset="1" stopColor="#0891b2" />
        </linearGradient>
        <linearGradient id={shine} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity="0.22" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
        <clipPath id={clip}><rect width="64" height="64" rx="16" /></clipPath>
      </defs>
      <rect width="64" height="64" rx="16" fill={`url(#${bg})`} />
      <g clipPath={`url(#${clip})`}><rect width="64" height="36" fill={`url(#${shine})`} /></g>
      <circle cx="32" cy="32" r="21" fill="none" stroke="#fff" strokeOpacity="0.38" strokeWidth="2.4" />
      <path d="M21 25h22M32 25v20" fill="none" stroke="#fff" strokeWidth="6.6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="43.1" cy="14.2" r="5.2" fill="#a5f3fc" stroke="#fff" strokeWidth="2" />
    </svg>
  );
}

export default function Logo({ size = 40, light = false, tagline = false }: { size?: number; light?: boolean; tagline?: boolean }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 12 }}>
      <LogoMark size={size} />
      <span style={{ lineHeight: 1.1 }}>
        <span style={{ display: "block", fontWeight: 800, fontSize: size * 0.5, letterSpacing: -0.4, color: light ? "#fff" : "#111827" }}>
          Takxila <span style={{ color: light ? "#67e8f9" : "#4f46e5" }}>Connect</span>
        </span>
        {tagline && <span style={{ display: "block", fontSize: Math.max(11, size * 0.28), color: light ? "#c7d2fe" : "#64748b", marginTop: 3 }}>One Team. One Workspace. Better Together.</span>}
      </span>
    </span>
  );
}
