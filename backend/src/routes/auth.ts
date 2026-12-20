import crypto from "crypto";
import { Router } from "express";
import bcrypt from "bcryptjs";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { clearSession, requireRole, roleId, setSession } from "../auth";
import { RoleName } from "../config";
import { one, query } from "../db";
import { asyncHandler, HttpError, parse } from "../http";
import { confirmCodeHtml, sendMail } from "../mail";

export const authRouter = Router();
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false });

const registerSchema = z.object({
  email: z.email().max(254),
  password: z.string().min(8).max(72),
  firstName: z.string().trim().min(1).max(100),
  lastName: z.string().trim().min(1).max(100),
  phone: z.string().trim().max(20).optional(),
  lang: z.enum(["ru", "be", "en"]).default("ru"),
});

const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
const makeCode = () => String(crypto.randomInt(100000, 1000000));

authRouter.post("/register", limiter, asyncHandler(async (req, res) => {
  const data = parse(registerSchema, req.body);
  const hash = await bcrypt.hash(data.password, 10);
  const code = makeCode();
  const user = await one<{ user_id: number }>(
    `INSERT INTO users (role_id, email, password_hash, first_name, last_name, phone, lang,
                        confirm_token_hash, confirm_expires)
     VALUES ($1, lower($2), $3, $4, $5, $6, $7, $8, now() + interval '24 hours')
     RETURNING user_id`,
    [roleId("buyer"), data.email, hash, data.firstName, data.lastName, data.phone || null, data.lang, sha256(code)],
  );
  await sendMail(data.email, "Код подтверждения регистрации", confirmCodeHtml(data.firstName, code));
  res.status(201).json({ id: user!.user_id, email: data.email.toLowerCase() });
}));

authRouter.post("/confirm", limiter, asyncHandler(async (req, res) => {
  const { email, code } = parse(
    z.object({
      email: z.email().max(254),
      code: z.string().regex(/^\d{6}$/, "Код из 6 цифр"),
    }),
    req.body,
  );
  const user = await one<{ user_id: number }>(
    `UPDATE users SET email_confirmed = TRUE, confirm_token_hash = NULL, confirm_expires = NULL
      WHERE lower(email) = lower($1)
        AND confirm_token_hash = $2
        AND confirm_expires > now()
        AND email_confirmed = FALSE
      RETURNING user_id`,
    [email, sha256(code)],
  );
  if (!user) throw new HttpError(400, "CODE_INVALID", "Неверный или устаревший код");
  res.json({ confirmed: true });
}));

authRouter.post("/resend-code", limiter, asyncHandler(async (req, res) => {
  const { email } = parse(z.object({ email: z.email().max(254) }), req.body);
  const user = await one<{ user_id: number; first_name: string; email_confirmed: boolean }>(
    `SELECT user_id, first_name, email_confirmed FROM users
      WHERE lower(email) = lower($1) AND is_active`,
    [email],
  );
  if (!user) throw new HttpError(404, "NOT_FOUND", "Пользователь не найден");
  if (user.email_confirmed) throw new HttpError(409, "ALREADY_CONFIRMED", "Почта уже подтверждена");

  const code = makeCode();
  await query(
    `UPDATE users SET confirm_token_hash = $1, confirm_expires = now() + interval '24 hours'
      WHERE user_id = $2`,
    [sha256(code), user.user_id],
  );
  await sendMail(email, "Код подтверждения регистрации", confirmCodeHtml(user.first_name, code));
  res.json({ ok: true });
}));

const loginSchema = z.object({ email: z.email(), password: z.string().min(1).max(72) });
const DUMMY_HASH = bcrypt.hashSync("dummy-password-for-timing", 10);

async function login(email: string, password: string, role: RoleName) {
  const user = await one<any>(
    `SELECT u.user_id, u.password_hash, u.email_confirmed, r.name AS role
       FROM users u JOIN roles r ON r.role_id = u.role_id
      WHERE lower(u.email) = lower($1) AND u.is_active`,
    [email],
  );
  const valid = await bcrypt.compare(password, user?.password_hash ?? DUMMY_HASH);
  const ok = user && valid && user.role === role;
  if (!ok) throw new HttpError(401, "BAD_CREDENTIALS", "Неверная почта или пароль");
  if (role === "buyer" && !user.email_confirmed) {
    throw new HttpError(403, "EMAIL_NOT_CONFIRMED", "Подтвердите почту кодом из письма");
  }
  return user.user_id as number;
}

authRouter.post("/login", limiter, asyncHandler(async (req, res) => {
  const { email, password } = parse(loginSchema, req.body);
  setSession(res, await login(email, password, "buyer"), "buyer");
  res.json({ ok: true });
}));

authRouter.post("/admin/login", limiter, asyncHandler(async (req, res) => {
  const { email, password } = parse(loginSchema, req.body);
  setSession(res, await login(email, password, "admin"), "admin");
  res.json({ ok: true });
}));

authRouter.post("/logout", (_req, res) => {
  clearSession(res);
  res.json({ ok: true });
});

authRouter.get("/me", asyncHandler(async (req, res) => {
  if (!req.user) return res.json({ user: null });
  const extra = await one<any>("SELECT phone, registered_at FROM users WHERE user_id = $1", [req.user.id]);
  res.json({ user: { ...req.user, phone: extra?.phone ?? null, registeredAt: extra?.registered_at } });
}));

const profileSchema = z.object({
  firstName: z.string().trim().min(1).max(100),
  lastName: z.string().trim().min(1).max(100),
  phone: z.string().trim().max(20).optional().nullable(),
  lang: z.enum(["ru", "be", "en"]),
});

authRouter.put("/me", requireRole("buyer", "admin"), asyncHandler(async (req, res) => {
  const p = parse(profileSchema, req.body);
  await query(
    "UPDATE users SET first_name = $1, last_name = $2, phone = $3, lang = $4 WHERE user_id = $5",
    [p.firstName, p.lastName, p.phone || null, p.lang, req.user!.id],
  );
  res.json({ ok: true });
}));
