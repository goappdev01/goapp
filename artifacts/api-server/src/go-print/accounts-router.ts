import { createHash } from "node:crypto";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { printIdSchema, printAccountLoginSchema, printAccountRegistrationSchema,
  printEnrollmentSchema, printShopEnrollmentSchema } from "@workspace/api-zod/go-print";
import { supabaseRequest } from "../lib/supabase";
import type { PrintStore, PrintIdentity } from "./store";

type Transport = typeof supabaseRequest;
export type PrintAccountConfig = { enabled: boolean; redirectUrl?: string; transport?: Transport };
type User = { id?: unknown; email?: unknown; is_anonymous?: unknown; email_confirmed_at?: unknown };
export async function verifiedPrintAccount(transport: Transport, authorization: string | undefined) {
  if (!authorization || !/^Bearer \S{1,8192}$/.test(authorization)) throw new AccountError(401, "ACCOUNT_ACCESS_FAILED");
  const result = await transport("/auth/v1/user", { headers: { Authorization: authorization } });
  if (!result.ok) throw new AccountError(result.status >= 500 ? 503 : 401, "ACCOUNT_ACCESS_FAILED");
  const user = await result.json() as User;
  if (!printIdSchema.safeParse(user.id).success || user.is_anonymous === true ||
    typeof user.email !== "string" || typeof user.email_confirmed_at !== "string" ||
    !Number.isFinite(Date.parse(user.email_confirmed_at))) throw new AccountError(401, "ACCOUNT_ACCESS_FAILED");
  return { id: user.id as string, email: user.email };
}
class AccountError extends Error { constructor(public status: number, public code: string) { super(code); } }

// The existing Supabase provider remains the only identity/password authority.
// This print-scoped facade adds validation, neutral responses and abuse limits.
export function createPrintAccountsRouter(store: () => PrintStore, supplied?: PrintAccountConfig) {
  const router = Router();
  const config = supplied ?? {
    enabled: process.env.GO_PRINT_ACCOUNTS_ENABLED === "1",
    redirectUrl: process.env.GO_PRINT_ACCOUNT_REDIRECT_URL,
  };
  const transport = config.transport ?? supabaseRequest;
  const buckets = new Map<string, { count: number; until: number }>();
  const limit = (req: Request, group: string, max: number) => {
    const now = Date.now();
    // Never trust forwarded addresses from arbitrary clients or store raw email.
    const key = createHash("sha256").update(`${group}:${req.socket.remoteAddress}:${group === "email" ? String(req.body?.email ?? "").trim().toLowerCase() : ""}`).digest("hex");
    let item = buckets.get(key);
    if (!item || item.until <= now) {
      if (buckets.size >= 10000) for (const [id, b] of buckets) if (b.until <= now) buckets.delete(id);
      if (!buckets.has(key) && buckets.size >= 10000) throw new AccountError(429, "ACCOUNT_TRY_LATER");
      item = { count: 0, until: now + 600000 }; buckets.set(key, item);
    }
    if (++item.count > max) throw new AccountError(429, "ACCOUNT_TRY_LATER");
  };
  const route = (action: (req: Request, res: Response) => Promise<void>) => async (req: Request, res: Response) => {
    res.set({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" });
    try {
      if (!config.enabled) throw new AccountError(503, "ACCOUNTS_NOT_CONFIGURED");
      limit(req, "requests", 300);
      await action(req, res);
    } catch (error) {
      if (error instanceof z.ZodError) res.status(400).json({ code: "ACCOUNT_CHECK_FIELDS" });
      else if (error instanceof AccountError) {
        if (error.status === 429) res.setHeader("Retry-After", "600");
        res.status(error.status).json({ code: error.code });
      } else res.status(503).json({ code: "ACCOUNT_SERVICE_UNAVAILABLE" });
    }
  };
  async function mailReady() {
    if (!config.redirectUrl) throw new AccountError(503, "ACCOUNT_EMAIL_NOT_CONFIGURED");
    const redirect = new URL(config.redirectUrl);
    if ((redirect.protocol !== "https:" && !(redirect.protocol === "http:" && ["localhost", "127.0.0.1"].includes(redirect.hostname))) || redirect.username || redirect.password || redirect.hash)
      throw new AccountError(503, "ACCOUNT_EMAIL_NOT_CONFIGURED");
    const settings = await transport("/auth/v1/settings");
    const body = await settings.json() as { disable_signup?: unknown; mailer_autoconfirm?: unknown } | null;
    if (!settings.ok || body?.disable_signup !== false || body?.mailer_autoconfirm !== false)
      throw new AccountError(503, "ACCOUNT_EMAIL_NOT_CONFIGURED");
  }
  const authHeaders = (req: Request) => ({ Authorization: req.header("authorization")! });
  async function own(req: Request) { return verifiedPrintAccount(transport, req.header("authorization")); }
  async function session(res: Response, result: globalThis.Response) {
    if (!result.ok) throw new AccountError(result.status === 429 ? 429 : result.status >= 500 ? 503 : 401, "ACCOUNT_ACCESS_FAILED");
    const parsed = z.object({ access_token: z.string().min(1).max(8192), refresh_token: z.string().min(1).max(8192) }).safeParse(await result.json());
    if (!parsed.success) throw new AccountError(401, "ACCOUNT_ACCESS_FAILED");
    const tokens = parsed.data;
    const user = await verifiedPrintAccount(transport, `Bearer ${tokens.access_token}`);
    res.json({ access_token: tokens.access_token, refresh_token: tokens.refresh_token, user });
  }
  router.get("/capabilities", async (_req, res) => {
    let registration = false;
    if (config.enabled) try { await mailReady(); registration = true; } catch { /* Fail closed. */ }
    res.setHeader("Cache-Control", "no-store");
    res.json({ accounts: config.enabled, registration, recovery: registration, email_delivery_verified: false });
  });
  router.post("/register", route(async (req, res) => {
    limit(req, "auth", 20); limit(req, "email", 5);
    const data = printAccountRegistrationSchema.parse(req.body);
    await mailReady();
    const redirect = new URL(config.redirectUrl!);
    if (data.kind === "professional") redirect.searchParams.set("empresa", "1");
    const result = await transport(`/auth/v1/signup?${new URLSearchParams({ redirect_to: redirect.href })}`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      // A choice of UI never grants an enterprise/admin role.
      body: JSON.stringify({ email: data.email, password: data.password, data: { full_name: data.full_name, role: "usuario" } }),
    });
    const body = (await result.json().catch(() => ({})) ?? {}) as { code?: unknown; error_code?: unknown; access_token?: unknown; email_confirmed_at?: unknown; user?: { email_confirmed_at?: unknown } };
    if (result.status === 429) throw new AccountError(429, "ACCOUNT_TRY_LATER");
    if (!result.ok && !["user_already_exists", "email_exists"].includes(String(body.code ?? body.error_code))) throw new AccountError(503, "ACCOUNT_SERVICE_UNAVAILABLE");
    if (body.access_token) throw new AccountError(503, "ACCOUNT_EMAIL_NOT_CONFIGURED");
    // Never disclose whether the provider created a user or masked a duplicate.
    res.status(202).json({ status: "check_email" });
  }));
  router.post("/login", route(async (req, res) => {
    limit(req, "auth", 20); limit(req, "email", 10);
    const data = printAccountLoginSchema.parse(req.body);
    await session(res, await transport("/auth/v1/token?grant_type=password", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
    }));
  }));
  router.post("/refresh", route(async (req, res) => {
    limit(req, "refresh", 100);
    const data = z.object({ refresh_token: z.string().min(1).max(8192) }).strict().parse(req.body);
    await session(res, await transport("/auth/v1/token?grant_type=refresh_token", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
    }));
  }));
  router.post("/recover", route(async (req, res) => {
    limit(req, "auth", 20); limit(req, "email", 5);
    const data = z.object({ email: printAccountLoginSchema.shape.email, state: z.string().regex(/^[A-Za-z0-9_-]{43}$/) }).strict().parse(req.body);
    await mailReady();
    const redirect = new URL(config.redirectUrl!); redirect.searchParams.set("recovery_state",data.state);
    const result = await transport(`/auth/v1/recover?${new URLSearchParams({ redirect_to: redirect.href })}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({email:data.email}),
    });
    if (result.status === 429) throw new AccountError(429, "ACCOUNT_TRY_LATER");
    if (result.status >= 500) throw new AccountError(503, "ACCOUNT_SERVICE_UNAVAILABLE");
    res.status(202).json({ status: "check_email" });
  }));
  router.post("/password", route(async (req, res) => {
    limit(req, "auth", 20); await own(req);
    const data = z.object({ password: printAccountRegistrationSchema.shape.password }).strict().parse(req.body);
    const result = await transport("/auth/v1/user", { method: "PUT", headers: { ...authHeaders(req), "Content-Type": "application/json" }, body: JSON.stringify(data) });
    if (!result.ok) throw new AccountError(401, "ACCOUNT_ACCESS_FAILED");
    res.json({ updated: true });
  }));
  router.get("/me", route(async (req, res) => { res.json(await own(req)); }));
  router.post("/logout", route(async (req, res) => {
    await own(req);
    const result = await transport("/auth/v1/logout?scope=local", { method: "POST", headers: authHeaders(req) });
    if (!result.ok) throw new AccountError(503, "ACCOUNT_SERVICE_UNAVAILABLE");
    res.status(204).end();
  }));
  router.get("/orders", route(async (req, res) => {
    const user = await own(req);
    const offset = z.coerce.number().int().min(0).max(100000).parse(req.query.offset ?? 0);
    res.json(await store().accountHistory({ id: user.id, anonymous: false }, offset));
  }));
  router.get("/businesses", route(async (req, res) => {
    const user = await own(req);
    const result = await transport(`/rest/v1/businesses?${new URLSearchParams({ owner_id: `eq.${user.id}`, select: "id,owner_id,name,verified", order: "created_at.desc", limit: "100" })}`, { headers: authHeaders(req) });
    const rows = await result.json();
    if (!result.ok || !Array.isArray(rows) || rows.some(row=>row.owner_id!==user.id)) throw new AccountError(503, "ACCOUNT_SERVICE_UNAVAILABLE");
    res.json(rows.map(row => ({ id: printIdSchema.parse(row.id), name: String(row.name), verified: row.verified === true })));
  }));
  router.post("/businesses", route(async (req, res) => {
    limit(req, "enrollment", 10); const user = await own(req);
    const data = printEnrollmentSchema.parse(req.body);
    const result = await transport("/rest/v1/rpc/submit_business_verification", { method: "POST",
      headers: { ...authHeaders(req), "Content-Type": "application/json" },
      body: JSON.stringify({ p_business_id: null, p_legal_name: data.legal_name, p_tax_id: data.tax_id, p_trading_name: data.trading_name, p_address: data.address }),
    });
    const rows = await result.json();
    if (!result.ok || !Array.isArray(rows) || rows.length !== 1 || rows[0].owner_id !== user.id || rows[0].verified !== false)
      throw new AccountError(503, "ACCOUNT_ENROLLMENT_UNAVAILABLE");
    res.status(201).json({ id: printIdSchema.parse(rows[0].id), name: rows[0].name, status: "pending_verification" });
  }));
  router.post("/shops", route(async (req, res) => {
    const user = await own(req); const data = printShopEnrollmentSchema.parse(req.body);
    // The database checks verified ownership again; no supplied role/owner is accepted.
    const shop = await store().enrollShop({ id: user.id, anonymous: false }, data.business_id, data.slug);
    res.status(201).json(shop);
  }));
  return router;
}
