import { Router } from "express";
import { requireAdmin, requireAdminPermission } from "../middleware/requireAdmin";
import { aiUsageControl, aiUsageAvailable, aiUsageRecording, aiUsageEnvironments, aiUsageModules, type AiUsageEnvironment, type AiModule } from "../lib/aiUsage";

const router = Router();
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const date = /^\d{4}-\d{2}-\d{2}$/;
const validDay = (value: unknown): value is string => typeof value === "string" && date.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const validEnvironment = (value: unknown) => aiUsageEnvironments.includes(value as AiUsageEnvironment);
router.use(requireAdmin, requireAdminPermission("ownership.manage"));

router.get("/capabilities", (_req, res) => {
  res.json({ available: aiUsageAvailable() });
});
router.use((_req, res, next) => {
  if (!aiUsageAvailable()) {
    res.status(503).json({ code: "AI_USAGE_MIGRATION_PENDING", error: "La medición y los límites nuevos están pendientes de instalación autorizada." });
    return;
  }
  next();
});

router.get("/", async (req, res) => {
  const { environment, from, until, module, userId } = req.query;
  const offset = req.query.offset === undefined ? 0 : Number(req.query.offset);
  if (!validEnvironment(environment) || !validDay(from) || !validDay(until) || from >= until
    || Date.parse(until) - Date.parse(from) > 367 * 86400000
    || module !== undefined && !aiUsageModules.includes(module as AiModule)
    || userId !== undefined && (typeof userId !== "string" || !uuid.test(userId))
    || !Number.isInteger(offset) || offset < 0 || offset > 1000000) {
    res.status(400).json({ error: "Revisa el periodo y los filtros." });
    return;
  }
  try {
    const result = await aiUsageControl(req.header("authorization"), "report", { environment, from, until, module, userId, offset });
    res.json({ ...result, recording: aiUsageRecording(environment as AiUsageEnvironment) });
  } catch { res.status(503).json({ error: "No se pudo consultar el consumo de IA." }); }
});

router.get("/tariffs", async (req, res) => {
  try { res.json(await aiUsageControl(req.header("authorization"), "tariffs", {})); }
  catch { res.status(503).json({ error: "No se pudieron consultar las tarifas." }); }
});

router.get("/protection", async (req, res) => {
  try { res.json(await aiUsageControl(req.header("authorization"), "demoPolicies", {})); }
  catch { res.status(503).json({ error: "No se pudo consultar la protección DEMO." }); }
});

const validAmount = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1e9;
const validCurrency = (value: unknown) => typeof value === "string" && /^[A-Z]{3}$/.test(value);
const text = (value: unknown, length: number) => typeof value === "string" && value.trim().length > 0 && value.length <= length;

router.post("/:operation", async (req, res) => {
  const operation = req.params.operation;
  const body = req.body ?? {};
  let payload: object;
  if (operation === "demoPolicy") {
    const { subject, suspendedUntil, ...values } = body;
    const integers = ["windowSeconds", "maxWindowCalls", "maxConcurrent", "dailyTokens", "duplicateSeconds", "maxRepeated"];
    const limits = Object.fromEntries([...integers,"dailyEur"].map(key=>[key,values[key]??null]));
    if (subject !== "global" && (typeof subject !== "string" || !uuid.test(subject))
      || suspendedUntil != null && suspendedUntil !== "" && (!validDay(suspendedUntil) || Date.parse(suspendedUntil) <= Date.now())
      || integers.some(key=>limits[key]!=null && (!Number.isSafeInteger(limits[key]) || limits[key]<1 || limits[key]>1e9))
      || limits.dailyEur!=null && !validAmount(limits.dailyEur)
      || (limits.windowSeconds!=null)!==(limits.maxWindowCalls!=null)
      || (limits.duplicateSeconds!=null)!==(limits.maxRepeated!=null)
      || limits.windowSeconds>86400 || limits.duplicateSeconds>86400) {
      res.status(400).json({error:"Revisa los límites y la fecha de reactivación."});return;
    }
    payload = { subject, limits, suspendedUntil:suspendedUntil||null };
  } else if (operation === "retention" && Number.isInteger(body.days) && body.days >= 1 && body.days <= 3650) {
    payload = { days: body.days };
  } else if (operation === "tariff" && typeof body.provider === "string" && /^[a-z0-9_-]{1,48}$/.test(body.provider)
    && typeof body.model === "string" && /^[a-zA-Z0-9._:-]{1,100}$/.test(body.model)
    && validDay(body.effectiveFrom) && validCurrency(body.currency) && text(body.source, 300)
    && [body.inputRate, body.outputRate, body.cachedRate, body.secondRate].every(rate => rate == null || validAmount(rate))
    && (validAmount(body.inputRate) && validAmount(body.outputRate) || validAmount(body.secondRate))
    && (body.eurRate == null || validAmount(body.eurRate) && body.eurRate > 0 && body.eurRate <= 1e6 && text(body.fxSource, 300))) {
    const { provider, model, effectiveFrom, currency, source, inputRate, outputRate, cachedRate, secondRate, eurRate, fxSource } = body;
    payload = { provider, model, effectiveFrom, currency, source, inputRate, outputRate, cachedRate, secondRate, eurRate, fxSource };
  } else if (operation === "reconcile" && validEnvironment(body.environment) && typeof body.requestId === "string" && uuid.test(body.requestId)
    && Number.isInteger(body.attempt) && body.attempt >= 1 && body.attempt <= 100 && validAmount(body.amount)
    && validCurrency(body.currency) && text(body.reference, 150)) {
    const { environment, requestId, attempt, amount, currency, reference } = body;
    payload = { environment, requestId, attempt, amount, currency, reference };
  } else {
    res.status(400).json({ error: "Revisa los datos antes de guardar." });
    return;
  }
  try { res.json(await aiUsageControl(req.header("authorization"), operation, payload)); }
  catch { res.status(503).json({ error: "No se confirmó el cambio. Comprueba el registro antes de reintentar." }); }
});

export default router;
