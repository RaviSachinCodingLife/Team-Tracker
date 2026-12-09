// Aceternity-style effects (tilt card, spotlight, moving border, marquee, text generate, magnetic button) built with Framer Motion + CSS
import { CSSProperties, MouseEvent, ReactNode, useEffect, useRef } from "react";
import { animate, motion, useInView, useMotionTemplate, useMotionValue, useSpring, useTransform } from "framer-motion";

export function Aurora() {
  useEffect(() => {
    const m = (e: globalThis.MouseEvent) => { document.documentElement.style.setProperty("--mx", e.clientX + "px"); document.documentElement.style.setProperty("--my", e.clientY + "px"); };
    window.addEventListener("mousemove", m); return () => window.removeEventListener("mousemove", m);
  }, []);
  return <div className="aurora"><i /><i /><i /><div className="grid-bg" /><div className="cursor-glow" /></div>;
}

export function TiltCard({ children, onClick, className = "", style }: { children: ReactNode; onClick?: () => void; className?: string; style?: CSSProperties }) {
  const mx = useMotionValue(0.5), my = useMotionValue(0.5);
  const rx = useSpring(useTransform(my, [0, 1], [8, -8]), { stiffness: 220, damping: 20 });
  const ry = useSpring(useTransform(mx, [0, 1], [-8, 8]), { stiffness: 220, damping: 20 });
  const px = useTransform(mx, (v) => v * 100), py = useTransform(my, (v) => v * 100);
  const spot = useMotionTemplate`radial-gradient(260px circle at ${px}% ${py}%, rgba(198,255,61,.16), rgba(155,107,255,.14) 45%, transparent 70%)`;
  const move = (e: MouseEvent<HTMLDivElement>) => { const r = e.currentTarget.getBoundingClientRect(); mx.set((e.clientX - r.left) / r.width); my.set((e.clientY - r.top) / r.height); };
  return (
    <motion.div onMouseMove={move} onMouseLeave={() => { mx.set(0.5); my.set(0.5); }} onClick={onClick} whileTap={onClick ? { scale: 0.98 } : undefined}
      style={{ rotateX: rx, rotateY: ry, transformPerspective: 900, cursor: onClick ? "pointer" : "default", height: "100%" }}>
      <div className={`glass card ${className}`} style={style}>
        <motion.div style={{ position: "absolute", inset: 0, background: spot, pointerEvents: "none" }} />
        <div style={{ position: "relative" }}>{children}</div>
      </div>
    </motion.div>
  );
}

export function CountUp({ to, suffix = "" }: { to: number; suffix?: string }) {
  const ref = useRef<HTMLSpanElement>(null); const inView = useInView(ref, { once: true });
  useEffect(() => {
    if (!inView) return;
    const c = animate(0, to, { duration: 1.4, ease: "easeOut", onUpdate: (v) => { if (ref.current) ref.current.textContent = Math.round(v) + suffix; } });
    return () => c.stop();
  }, [inView, to, suffix]);
  return <span ref={ref}>0{suffix}</span>;
}

export function GlowButton({ children, onClick }: { children: ReactNode; onClick?: () => void }) {
  const x = useMotionValue(0), y = useMotionValue(0), sx = useSpring(x, { stiffness: 200, damping: 14 }), sy = useSpring(y, { stiffness: 200, damping: 14 });
  return (
    <motion.button className="gborder" onClick={onClick} style={{ x: sx, y: sy }}
      onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); x.set((e.clientX - r.left - r.width / 2) * 0.25); y.set((e.clientY - r.top - r.height / 2) * 0.4); }}
      onMouseLeave={() => { x.set(0); y.set(0); }}><span>{children}</span></motion.button>
  );
}

export function TextReveal({ text }: { text: string }) {
  return <span>{text.split(" ").map((w, i) => (
    <motion.span key={i} style={{ display: "inline-block", marginRight: "0.26em" }} initial={{ opacity: 0, filter: "blur(12px)", y: 14 }}
      animate={{ opacity: 1, filter: "blur(0px)", y: 0 }} transition={{ delay: 0.09 * i, duration: 0.6 }}>{w}</motion.span>))}</span>;
}

export function Marquee({ children }: { children: ReactNode }) {
  return <div className="marquee"><div className="track">{children}{children}</div></div>;
}

export function AvatarRing({ name, src, value, size = 72 }: { name: string; src?: string; value: number; size?: number }) {
  return (
    <div className="ring" style={{ width: size, height: size, ["--v" as string]: `${value}%` }}>
      <div className="av">{src ? <img src={src} alt={name} /> : name[0]}</div>
    </div>
  );
}
export function Av({ name, src }: { name?: string; src?: string }) {
  return <div className="av sm">{src ? <img src={src} alt={name ?? ""} /> : (name ?? "?")[0]}</div>;
}
