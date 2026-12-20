import fs from "fs";
import path from "path";
import nodemailer from "nodemailer";
import { config } from "./config";

const outbox = path.resolve(__dirname, "..", "mail-outbox");

const STATUS_RU: Record<string, string> = {
  new: "новый",
  paid: "оплачен",
  packed: "собран",
  issued: "выдан",
  cancelled: "отменён",
};

const transport = config.smtp.host
  ? nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.port === 465,
      auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
    })
  : nodemailer.createTransport({ streamTransport: true, buffer: true, newline: "unix" });

/** Проверка SMTP при старте сервера (если задан SMTP_HOST). */
export async function verifyMailTransport() {
  if (!config.smtp.host) {
    console.warn("[mail] SMTP_HOST не задан: письма пишутся в backend/mail-outbox (без доставки на почту)");
    return;
  }
  await transport.verify();
  console.log(`[mail] SMTP готов: ${config.smtp.host}:${config.smtp.port}`);
}

export async function sendMail(to: string, subject: string, html: string) {
  const info = await transport.sendMail({
    from: config.mailFrom,
    to,
    subject,
    html,
  });

  if (!config.smtp.host) {
    fs.mkdirSync(outbox, { recursive: true });
    const file = path.join(outbox, `${Date.now()}-${to.replace(/[^a-z0-9@.]/gi, "_")}.eml`);
    const raw = (info as { message?: Buffer }).message ?? Buffer.from(html);
    fs.writeFileSync(file, raw);
    console.log(`[mail] ${subject} -> ${to} (файл ${file})`);
    return;
  }

  console.log(`[mail] ${subject} -> ${to} (id ${info.messageId})`);
}

const escape = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function confirmCodeHtml(name: string, code: string) {
  return `<p>Здравствуйте, ${escape(name)}!</p>
<p>Код подтверждения регистрации в магазине «ПРОКниги»:</p>
<p style="font-size:28px;font-weight:bold;letter-spacing:4px">${escape(code)}</p>
<p>Введите код на сайте. Он действует 24 часа. Никому его не сообщайте.</p>`;
}

export function orderEmailHtml(name: string, order: any, items: any[]) {
  const rows = items
    .map((i) => `<tr><td>${escape(i.title)}</td><td>${i.quantity}</td><td>${Number(i.price).toFixed(2)} BYN</td></tr>`)
    .join("");
  return `<p>Здравствуйте, ${escape(name)}!</p>
<p>Заказ № ${order.order_id} оформлен. Статус: <b>${STATUS_RU[order.status] ?? order.status}</b>.</p>
<table border="1" cellpadding="4" cellspacing="0"><tr><th>Книга</th><th>Кол-во</th><th>Цена</th></tr>${rows}</table>
<p>Сумма: ${Number(order.subtotal).toFixed(2)} BYN, скидка: ${Number(order.discount_sum).toFixed(2)} BYN.</p>
<p><b>К оплате: ${Number(order.total).toFixed(2)} ${escape(order.currency_code)}</b></p>
<p>Статус заказа можно смотреть в разделе «Мои заказы».</p>`;
}

export function orderStatusEmailHtml(name: string, orderId: number, status: string) {
  const label = STATUS_RU[status] ?? status;
  return `<p>Здравствуйте, ${escape(name)}!</p>
<p>Статус заказа № ${orderId} изменён: <b>${escape(label)}</b>.</p>
<p>Подробности — в разделе «Мои заказы» на сайте магазина.</p>`;
}
