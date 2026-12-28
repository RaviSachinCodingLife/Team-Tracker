// Shows "@Full Name" mentions highlighted inside a message.
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export default function Mentions({ text, names }: { text: string; names: string[] }) {
  const list = names.filter(Boolean);
  if (!list.length) return <>{text}</>;
  const re = new RegExp(`(@(?:${list.map(esc).join("|")}))`, "gi");
  return <>{text.split(re).map((p, i) => (i % 2 ? <span key={i} className="mention">{p}</span> : <span key={i}>{p}</span>))}</>;
}
