// Takxila Connect logo: three connected nodes forming a "T" (people joined into one team).
export function LogoMark({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" style={{ flex: "none" }}>
      <defs><linearGradient id="tcg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#4f46e5" /><stop offset="1" stopColor="#06b6d4" /></linearGradient></defs>
      <rect width="48" height="48" rx="13" fill="url(#tcg)" />
      <path d="M13 17h22M24 17v17" stroke="#fff" strokeWidth="4.6" strokeLinecap="round" fill="none" />
      <circle cx="13" cy="17" r="4.2" fill="#fff" /><circle cx="35" cy="17" r="4.2" fill="#fff" />
      <circle cx="24" cy="35" r="4.2" fill="#fff" /><circle cx="24" cy="35" r="1.8" fill="#4f46e5" />
    </svg>
  );
}
export default function Logo({ size = 40, light = false, tagline = false }: { size?: number; light?: boolean; tagline?: boolean }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 12 }}>
      <LogoMark size={size} />
      <span style={{ lineHeight: 1.1 }}>
        <span style={{ display: "block", fontWeight: 800, fontSize: size * 0.5, letterSpacing: -0.4, color: light ? "#fff" : "#111827" }}>Takxila <span style={{ color: light ? "#67e8f9" : "#4f46e5" }}>Connect</span></span>
        {tagline && <span style={{ display: "block", fontSize: Math.max(11, size * 0.28), color: light ? "#c7d2fe" : "#64748b", marginTop: 3 }}>One Team. One Workspace. Better Together.</span>}
      </span>
    </span>
  );
}
