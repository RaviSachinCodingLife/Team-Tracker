// Email (optional). Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and MAIL_FROM. For Gmail use smtp.gmail.com, port 465 and an App Password.
const nodemailer = require("nodemailer");
let transport = null, outbox = [];
function configured() { return !!process.env.SMTP_HOST; }
function getTransport() {
  if (transport) return transport;
  if (!configured()) return null;
  if (process.env.SMTP_HOST === "json") transport = nodemailer.createTransport({ jsonTransport: true }); // used by the automated tests: nothing is really sent
  else transport = nodemailer.createTransport({ host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 465), secure: Number(process.env.SMTP_PORT || 465) === 465, auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined });
  return transport;
}
async function sendMail({ to, subject, html, text }) {
  const t = getTransport();
  if (!t) throw Object.assign(new Error("Email is not set up on the server (SMTP settings are missing)."), { status: 400 });
  const info = await t.sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER || "Takxila Connect <no-reply@takxila.local>", to, subject, html, text });
  if (process.env.SMTP_HOST === "json") outbox.push({ to, subject });
  return info;
}
module.exports = { configured, sendMail, outbox };
