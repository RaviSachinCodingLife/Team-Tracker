// Small crypto helpers: encrypt sensitive values at rest (bank account, PAN, 2FA secrets) and TOTP for two-factor login.
const crypto = require("crypto");

const key = () => crypto.createHash("sha256").update(process.env.DATA_KEY || process.env.JWT_SECRET || "takxila-connect-dev-key").digest();
function encrypt(text) {
  if (text === undefined || text === null || text === "") return "";
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([c.update(String(text), "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), enc.toString("base64")].join(":");
}
function decrypt(blob) {
  if (!blob) return "";
  try {
    const [v, iv, tag, enc] = String(blob).split(":");
    if (v !== "v1") return "";
    const d = crypto.createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64"));
    d.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([d.update(Buffer.from(enc, "base64")), d.final()]).toString("utf8");
  } catch { return ""; } // wrong key or damaged value
}
const mask = (v) => { const s = String(v || ""); return s ? "•".repeat(Math.max(0, s.length - 4)) + s.slice(-4) : ""; };
const sha = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");

// ---- TOTP (RFC 6238, works with Google Authenticator, Microsoft Authenticator, Authy) ----
const ALPHA = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function base32(buf) { let bits = "", out = ""; for (const b of buf) bits += b.toString(2).padStart(8, "0"); for (let i = 0; i < bits.length; i += 5) out += ALPHA[parseInt(bits.slice(i, i + 5).padEnd(5, "0"), 2)]; return out; }
function unbase32(str) { let bits = ""; for (const ch of String(str).replace(/=+$/, "").toUpperCase()) { const i = ALPHA.indexOf(ch); if (i < 0) continue; bits += i.toString(2).padStart(5, "0"); } const out = []; for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2)); return Buffer.from(out); }
const newSecret = () => base32(crypto.randomBytes(20));
function hotp(secret, counter) {
  const buf = Buffer.alloc(8); buf.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac("sha1", unbase32(secret)).update(buf).digest(), o = h[h.length - 1] & 15;
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1e6)).padStart(6, "0");
}
function verifyTotp(secret, code, at = Date.now()) {
  const c = String(code || "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(c) || !secret) return false;
  const step = Math.floor(at / 30000);
  for (let w = -1; w <= 1; w++) if (crypto.timingSafeEqual(Buffer.from(hotp(secret, step + w)), Buffer.from(c))) return true;
  return false;
}
const otpauth = (email, secret) => `otpauth://totp/${encodeURIComponent("Takxila Connect")}:${encodeURIComponent(email)}?secret=${secret}&issuer=${encodeURIComponent("Takxila Connect")}&digits=6&period=30`;
const backupCodes = () => Array.from({ length: 8 }, () => crypto.randomBytes(4).toString("hex"));

module.exports = { encrypt, decrypt, mask, sha, newSecret, hotp, verifyTotp, otpauth, backupCodes };
