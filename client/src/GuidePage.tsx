import { motion } from "framer-motion";
import guide from "./guide.json";

export default function GuidePage() {
  return (
    <div className="guide">
      <h1 className="h1" style={{ fontSize: "clamp(34px,4.5vw,56px)", marginBottom: 8 }}>How to use Pulse</h1>
      <p className="sub" style={{ marginBottom: 28 }}>A short guide for the whole team. A printable copy is in USER_GUIDE.md.</p>
      <div className="guide-grid">
        {guide.map((s, i) => (
          <motion.section key={s.title} className="glass card" initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-40px" }} transition={{ duration: 0.45 }}>
            <div className="gnum">{String(i + 1).padStart(2, "0")}</div>
            <h3 className="t">{s.title}</h3>
            {s.intro && <p className="mut" style={{ marginTop: 0, lineHeight: 1.55 }}>{s.intro}</p>}
            {s.steps.length > 0 && <ol className="gsteps">{s.steps.map((t) => <li key={t}>{t}</li>)}</ol>}
          </motion.section>
        ))}
      </div>
    </div>
  );
}
