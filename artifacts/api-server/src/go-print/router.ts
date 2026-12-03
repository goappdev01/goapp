import {
  Router,
  type Request,
  type Response,
  type NextFunction,
} from "express";
import { createPrintPool } from "@workspace/db/go-print";
import {
  printIdSchema,
  toPrintTracking,
  PrintRuleError,
  PrintPricingError,
  PRINT_LIMITS,
  ZodError,
  printQrResolveSchema,
} from "@workspace/api-zod/go-print";
import { bearerHeader, supabaseRequest } from "../lib/supabase";
import { PrintStore, type PrintAccess, type PrintIdentity } from "./store";
import { PrintPricingStore } from "./pricing-store";
import { PrintOperationsStore } from "./operations-store";
import { mountPrintOperations } from "./operations-router";
import { PrintDocumentSecurityStore } from "./document-security-store";
import { mountDesktopAgent, type DesktopRuntime } from "./desktop-router";
import { PrintDesktopStore } from "./desktop-store";
import { PrintReviewStore } from "./review-store";
import { mountPrintReview } from "./review-router";
import {PrintResultStore} from './print-result-store';
import {mountPrintResults} from './print-result-router';
import { createPrintAccountsRouter, type PrintAccountConfig } from "./accounts-router";
import {
  preflightPrintFile,
  printDigest,
  unavailablePrintAnalyzer,
  SupabasePrintStorage,
  type PrintAnalyzer,
  type PrintStorage,
  type PrintAnalysis,
} from "./files";

export type PrintRuntime = {
  store: PrintStore;
  storage: PrintStorage;
  analyzer: PrintAnalyzer;
  resolveIdentity(authorization: string | undefined): Promise<PrintIdentity>;
  accounts?: PrintAccountConfig;
  desktop?: DesktopRuntime;
};
export async function resolvePrintIdentity(
  authorization: string | undefined,
): Promise<PrintIdentity> {
  if (!authorization) return null;
  if (!/^Bearer \S+$/.test(authorization))
    throw new PrintRuleError("PRINT_AUTH_REQUIRED");
  let response: globalThis.Response;
  try {
    response = await supabaseRequest("/auth/v1/user", {
      headers: bearerHeader(authorization),
    });
  } catch {
    throw new PrintRuleError("PRINT_AUTH_UNAVAILABLE");
  }
  if (!response.ok)
    throw new PrintRuleError(
      [401, 403].includes(response.status)
        ? "PRINT_AUTH_REQUIRED"
        : "PRINT_AUTH_UNAVAILABLE",
    );
  const user = (await response.json()) as {
    id?: unknown;
    is_anonymous?: unknown;
    email_confirmed_at?: unknown;
  };
  const id = printIdSchema.safeParse(user.id);
  if (
    !id.success ||
    (user.is_anonymous !== undefined && typeof user.is_anonymous !== "boolean")
  )
    throw new PrintRuleError("PRINT_AUTH_REQUIRED");
  if (user.is_anonymous !== true && (typeof user.email_confirmed_at !== "string" || !Number.isFinite(Date.parse(user.email_confirmed_at))))
    throw new PrintRuleError("PRINT_AUTH_REQUIRED");
  return { id: id.data, anonymous: user.is_anonymous === true };
}
let liveRuntime: PrintRuntime | undefined;
function configuredRuntime(): PrintRuntime {
  if (liveRuntime) return liveRuntime;
  if (
    process.env.GO_PRINT_ENABLED !== "1" ||
    !process.env.GO_PRINT_DATABASE_URL ||
    !process.env.SUPABASE_URL ||
    !process.env.GO_PRINT_STORAGE_SERVICE_KEY
  )
    throw new PrintRuleError("PRINT_NOT_CONFIGURED");
  liveRuntime = {
    store: new PrintResultStore(
      createPrintPool(process.env.GO_PRINT_DATABASE_URL),
    ),
    storage: new SupabasePrintStorage(
      process.env.SUPABASE_URL,
      process.env.GO_PRINT_STORAGE_SERVICE_KEY,
    ),
    analyzer: unavailablePrintAnalyzer,
    resolveIdentity: resolvePrintIdentity,
  };
  if(process.env.GO_PRINT_DESKTOP_ENABLED==="1"&&process.env.GO_PRINT_AGENT_INSTALLER&&process.env.GO_PRINT_DESKTOP_ORIGIN){
    liveRuntime.desktop={store:new PrintDesktopStore(createPrintPool(process.env.GO_PRINT_DATABASE_URL)),origin:process.env.GO_PRINT_DESKTOP_ORIGIN,installer:process.env.GO_PRINT_AGENT_INSTALLER,shopOrigin:process.env.GO_PRINT_PUBLIC_ORIGIN};
  }
  if (process.env.GO_PRINT_CLEANUP_ENABLED === "1") {
    const businesses = (process.env.GO_PRINT_CLEANUP_BUSINESSES ?? "").split(",").filter(Boolean).map(id => printIdSchema.parse(id));
    if (!businesses.length) throw new PrintRuleError("PRINT_CLEANUP_NOT_CONFIGURED");
    startPrintCleanupWorker(liveRuntime,businesses);
  }
  return liveRuntime;
}
function errorStatus(code: string) {
  if (["PRINT_QR_EXPIRED","PRINT_QR_REVOKED"].includes(code)) return 410;
  if (
    [
      "PRINT_TARIFF_MISSING",
      "PRINT_TARIFF_UNAVAILABLE",
      "PRINT_TARIFF_CHANGED",
      "PRINT_PRICE_CHANGED",
      "PRINT_PRICE_ALREADY_CONFIRMED",
      "AUTOMATIC_PRICE_REQUIRED",
      "PRINT_PAPER_TYPE_NOT_CONFIGURED",
    ].includes(code)
  )
    return 409;
  if (
    [
      "PRINT_ORDER_NOT_FOUND",
      "PRINT_DOCUMENT_NOT_FOUND",
      "PRINT_SHOP_NOT_FOUND",
    ].includes(code)
  )
    return 404;
  if (code === "PRINT_AUTH_REQUIRED") return 401;
  if (code === "PRINT_ACCESS_DENIED") return 403;
  if (code === "UPLOAD_TIMEOUT") return 408;
  if (/SIZE_EXCEEDED|SIZE_MISMATCH/.test(code)) return 413;
  if (/RATE_LIMIT|DAILY_LIMIT|UPLOAD_RETRY_LIMIT|UPLOAD_BUSY|DOWNLOAD_BUSY/.test(code))
    return 429;
  if (
    /NOT_CONFIGURED|UNAVAILABLE$|AUTH_UNAVAILABLE/.test(code) &&
    !/SLOT_UNAVAILABLE|OPTION_UNAVAILABLE|DRAWER_UNAVAILABLE/.test(code)
  )
    return 503;
  if (code === "DOCUMENT_NOT_VALIDATED") return 423;
  if (/^INVALID_|^FILE_|^ACTIVE_PDF|^IMAGE_|^ANIMATED_|^JPEG_/.test(code))
    return 422;
  return 409;
}
async function readUpload(req: Request, expected: number) {
  const declared = req.header("content-length");
  if (
    declared &&
    (!/^\d+$/.test(declared) ||
      Number(declared) > expected ||
      Number(declared) > PRINT_LIMITS.fileBytes)
  )
    throw new PrintRuleError("FILE_SIZE_EXCEEDED");
  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let length = 0;
    const cleanup = () => {
      clearTimeout(timer);
      req.off("data", data);
      req.off("end", end);
      req.off("aborted", aborted);
      req.off("error", aborted);
    };
    const stop = (code: string) => {
      cleanup();
      req.pause();
      reject(new PrintRuleError(code));
    };
    const data = (chunk: Buffer) => {
      length += chunk.length;
      if (length > expected || length > PRINT_LIMITS.fileBytes)
        stop("FILE_SIZE_EXCEEDED");
      else chunks.push(chunk);
    };
    const end = () => {
      cleanup();
      if (length !== expected) reject(new PrintRuleError("FILE_SIZE_MISMATCH"));
      else resolve(Buffer.concat(chunks, length));
    };
    const aborted = () => stop("UPLOAD_INTERRUPTED");
    const timer = setTimeout(() => stop("UPLOAD_TIMEOUT"), 30000);
    req.on("data", data);
    req.once("end", end);
    req.once("aborted", aborted);
    req.once("error", aborted);
  });
}

export function createPrintRouter(runtime?: PrintRuntime) {
  const router = Router();
  // Injected runtimes (local demos/tests) never contact external Auth by default.
  router.use("/accounts", createPrintAccountsRouter(
    () => (runtime ?? configuredRuntime()).store,
    runtime ? runtime.accounts ?? { enabled: false } : undefined,
  ));
  const buckets = new Map<string, { count: number; until: number }>();
  let uploads = 0;
  const rate = (req: Request, maximum: number) => {
    const key = printDigest(
        `${req.socket.remoteAddress ?? "unknown"}:${maximum}`,
      ),
      now = Date.now();
    const bucket = buckets.get(key);
    if (bucket && bucket.until > now) {
      if (++bucket.count > maximum)
        throw new PrintRuleError("PRINT_RATE_LIMIT");
    } else {
      if (buckets.size >= 5000) buckets.delete(buckets.keys().next().value!);
      buckets.set(key, { count: 1, until: now + 600000 });
    }
  };
  const route =
    (
      handler: (
        req: Request,
        res: Response,
        service: PrintRuntime,
        access: PrintAccess,
      ) => Promise<void>,
    ) =>
    async (req: Request, res: Response, next: NextFunction) => {
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      try {
        const agentTransport=/^\/businesses\/[a-f\d-]{36}\/agents\/[a-f\d-]{36}\/(?:next|report|capabilities|inventory|configuration|check|jobs\/|demo\/)/i.test(req.path)&&Boolean(req.header("x-go-print-agent-token"));
        rate(req, agentTransport?2500:300);
        const service = runtime ?? configuredRuntime();
        const identity = await service.resolveIdentity(
          req.header("authorization"),
        );
        const access = {
          identity,
          tracking_token: req.header("x-go-print-token"),
          upload_token: req.header("x-go-print-upload-token"),
        };
        await handler(req, res, service, access);
      } catch (error) {
        next(error);
      }
    };
  const ids = (req: Request) => ({
    businessId: printIdSchema.parse(req.params.businessId),
    orderId: printIdSchema.parse(req.params.orderId),
  });
  const pricing = (service: PrintRuntime) => {
    if (!(service.store instanceof PrintPricingStore))
      throw new PrintRuleError("PRINT_PRICING_NOT_CONFIGURED");
    return service.store;
  };
  mountPrintOperations(router,route);
  mountDesktopAgent(router,route);
  mountPrintReview(router,route);
  mountPrintResults(router,route);
  router.post("/qr/resolve",route(async(req,res,service,access)=>{
    rate(req,30);
    const {reference,audience}=printQrResolveSchema.parse(req.body);
    res.setHeader("Referrer-Policy","no-referrer");
    if (reference.kind==="shop") {
      const catalog=await service.store.catalog(reference.slug);
      res.json({kind:"shop",slug:catalog.shop.slug,business:catalog.shop.business_id});
    } else res.json(await service.store.orderQr(reference.business,reference.order,
      {identity:access.identity,...(audience==="client"?{tracking_token:reference.token}:{})},audience==="staff",reference.slug));
  }));
  router.get("/businesses/:businessId/orders/:orderId/qr",route(async(req,res,service,access)=>{
    const {businessId,orderId}=ids(req);res.setHeader("Referrer-Policy","no-referrer");
    res.json(await service.store.orderQr(businessId,orderId,access));
  }));
  router.post("/businesses/:businessId/orders/:orderId/qr/revoke",route(async(req,res,service,access)=>{
    const {businessId,orderId}=ids(req);
    if (!req.body || typeof req.body!=="object" || Array.isArray(req.body) || Object.keys(req.body).length) throw new PrintRuleError("INVALID_PRINT_REQUEST");
    res.json(await service.store.revokeOrderQr(businessId,orderId,access));
  }));
  router.get(
    "/shops/:slug/tariffs",
    route(async (req, res, service) => {
      res.json(await pricing(service).publicTariffs(req.params.slug as string));
    }),
  );
  router.get(
    "/businesses/:businessId/tariffs",
    route(async (req, res, service, access) => {
      res.json(
        await pricing(service).tariffs(
          printIdSchema.parse(req.params.businessId),
          access.identity,
        ),
      );
    }),
  );
  router.put(
    "/businesses/:businessId/tariffs",
    route(async (req, res, service, access) => {
      res.json(
        await pricing(service).setTariffs(
          printIdSchema.parse(req.params.businessId),
          req.body,
          access.identity,
        ),
      );
    }),
  );
  router.post(
    "/businesses/:businessId/pricing/orders",
    route(async (req, res, service, access) => {
      rate(req, 10);
      const result = await pricing(service).createPriced(
        printIdSchema.parse(req.params.businessId),
        req.body,
        access.identity,
      );
      res
        .status(201)
        .json({
          ...result,
          order: {
            ...toPrintTracking(result.order),
            version: result.order.version,
          },
        });
    }),
  );
  router.get(
    "/businesses/:businessId/orders/:orderId/pricing",
    route(async (req, res, service, access) => {
      const { businessId, orderId } = ids(req);
      res.json(await pricing(service).pricing(businessId, orderId, access));
    }),
  );
  router.put(
    "/businesses/:businessId/orders/:orderId/pricing/selection",
    route(async (req, res, service, access) => {
      const { businessId, orderId } = ids(req);
      res.json(
        await pricing(service).changeSelection(
          businessId,
          orderId,
          req.body,
          access,
        ),
      );
    }),
  );
  router.post(
    "/businesses/:businessId/orders/:orderId/pricing/confirm",
    route(async (req, res, service, access) => {
      const { businessId, orderId } = ids(req);
      res.json(
        await pricing(service).confirmPrice(
          businessId,
          orderId,
          req.body,
          access,
        ),
      );
    }),
  );
  router.get("/capabilities", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({
      configured: Boolean(
        runtime ||
        (process.env.GO_PRINT_ENABLED === "1" &&
          process.env.GO_PRINT_DATABASE_URL &&
          process.env.SUPABASE_URL &&
          process.env.GO_PRINT_STORAGE_SERVICE_KEY),
      ),
      file_types: ["application/pdf", "image/jpeg", "image/png"],
      limits: PRINT_LIMITS,
      validation: runtime?.analyzer.name ?? "unavailable",
      automatic_printing: false,
    });
  });
  router.get(
    "/shops/:slug",
    route(async (req, res, service) => {
      res.json(await service.store.catalog(req.params.slug as string));
    }),
  );
  router.post(
    "/businesses/:businessId/orders",
    route(async (req, res, service, access) => {
      rate(req, 10);
      const result = await service.store.create(
        printIdSchema.parse(req.params.businessId),
        req.body,
        access.identity,
      );
      res
        .status(201)
        .json({
          ...result,
          order: {
            ...toPrintTracking(result.order),
            version: result.order.version,
          },
        });
    }),
  );
  router.get(
    "/businesses/:businessId/orders/:orderId",
    route(async (req, res, service, access) => {
      const { businessId, orderId } = ids(req),
        result = await service.store.get(businessId, orderId, access);
      res.json({
        order: {
          ...toPrintTracking(result.order),
          version: result.order.version,
        },
        documents: result.documents,
      });
    }),
  );
  router.get(
    "/businesses/:businessId/queue",
    route(async (req, res, service, access) => {
      const orders = await service.store.queue(
        printIdSchema.parse(req.params.businessId),
        access.identity,
      );
      res.json(orders.map(({ customer_id: _customer, ...order }) => order));
    }),
  );
  router.get(
    "/businesses/:businessId/orders/:orderId/management",
    route(async (req, res, service, access) => {
      const { businessId, orderId } = ids(req);
      const detail = await service.store.staffDetail(
        businessId,
        orderId,
        access.identity,
      );
      const { documents } = await service.store.get(
        businessId,
        orderId,
        access,
      );
      res.json({ ...detail, documents });
    }),
  );
  router.get(
    "/businesses/:businessId/configuration",
    route(async (req, res, service, access) => {
      res.json(
        await service.store.configuration(
          printIdSchema.parse(req.params.businessId),
          access.identity,
        ),
      );
    }),
  );
  router.post(
    "/businesses/:businessId/pickup/lookup",
    route(async (req, res, service, access) => {
      rate(req, 30);
      if (
        !req.body ||
        typeof req.body.code !== "string" ||
        Object.keys(req.body).some((key) => key !== "code")
      )
        throw new PrintRuleError("INVALID_PICKUP_CODE");
      res.json(
        await service.store.pickup(
          printIdSchema.parse(req.params.businessId),
          req.body.code,
          access.identity,
        ),
      );
    }),
  );
  router.post(
    "/businesses/:businessId/orders/:orderId/quote",
    route(async (req, res, service, access) => {
      const { businessId, orderId } = ids(req);
      res.json(
        await service.store.quote(
          businessId,
          orderId,
          req.body,
          access.identity,
        ),
      );
    }),
  );
  router.post(
    "/businesses/:businessId/orders/:orderId/approve",
    route(async (req, res, service, access) => {
      const { businessId, orderId } = ids(req),
        order = await service.store.approve(
          businessId,
          orderId,
          req.body,
          access,
        );
      res.json({ ...toPrintTracking(order), version: order.version });
    }),
  );
  router.post(
    "/businesses/:businessId/orders/:orderId/decline",
    route(async (req, res, service, access) => {
      const { businessId, orderId } = ids(req),
        order = await service.store.decline(
          businessId,
          orderId,
          req.body,
          access,
        );
      res.json({ ...toPrintTracking(order), version: order.version });
    }),
  );
  router.post(
    "/businesses/:businessId/orders/:orderId/transitions",
    route(async (req, res, service, access) => {
      const { businessId, orderId } = ids(req);
      res.json(
        await service.store.transition(
          businessId,
          orderId,
          req.body,
          access.identity,
        ),
      );
    }),
  );
  router.put(
    "/businesses/:businessId/orders/:orderId/documents/:documentId",
    route(async (req, res, service, access) => {
      const { businessId, orderId } = ids(req),
        documentId = printIdSchema.parse(req.params.documentId);
      if (uploads >= 2) throw new PrintRuleError("UPLOAD_BUSY");
      uploads++;
      let upload: Awaited<ReturnType<PrintStore["beginUpload"]>> | undefined,
        finished = false;
      try {
        upload = await service.store.beginUpload(
          businessId,
          orderId,
          documentId,
          access,
        );
        const mime = req
          .header("content-type")
          ?.split(";")[0]
          .trim()
          .toLowerCase();
        if (
          mime !== upload.document.mime_type ||
          req.header("content-encoding")
        )
          throw new PrintRuleError("FILE_TYPE_NOT_SUPPORTED");
        const bytes = await readUpload(req, upload.document.size_bytes);
        let analysis: PrintAnalysis,
          digest: string | null = null,
          stored = false;
        try {
          digest = preflightPrintFile(bytes, mime, upload.document.original_name).sha256;
        } catch (error) {
          if (!(error instanceof PrintRuleError)) throw error;
          const result = await service.store.finishUpload(
            businessId,
            orderId,
            upload.document,
            upload.lease_id,
            null,
            { verdict: "rejected", reason: error.code },
            false,
            access.identity,
          );
          finished = true;
          res.status(422).json(result);
          return;
        }
        await service.storage.put(upload.document.storage_key, bytes, mime);
        stored = true;
        let analysisTimer: ReturnType<typeof setTimeout> | undefined;
        try {
          analysis = await Promise.race([
            service.analyzer.analyze(bytes, mime),
            new Promise<PrintAnalysis>((resolve) => {
              analysisTimer = setTimeout(
                () =>
                  resolve({
                    verdict: "unavailable",
                    reason: "ANALYZER_TIMEOUT",
                  }),
                10000,
              );
            }),
          ]);
        } catch {
          analysis = { verdict: "unavailable", reason: "ANALYZER_FAILED" };
        } finally {
          if (analysisTimer) clearTimeout(analysisTimer);
        }
        if (
          analysis.verdict === "validated" &&
          (analysis.sha256 !== digest ||
            !Number.isInteger(analysis.page_count) ||
            analysis.page_count < 1 ||
            analysis.page_count > PRINT_LIMITS.pages)
        )
          analysis = {
            verdict: "unavailable",
            reason: "INVALID_ANALYZER_RESULT",
          };
        const result = await service.store.finishUpload(
          businessId,
          orderId,
          upload.document,
          upload.lease_id,
          digest,
          analysis,
          stored,
          access.identity,
        );
        finished = true;
        res
          .status(
            result.status === "rejected"
              ? 422
              : result.status === "validated"
                ? 200
                : 202,
          )
          .json(result);
      } finally {
        uploads--;
        if (upload && !finished)
          await service.store
            .abandonUpload(
              businessId,
              orderId,
              documentId,
              upload.lease_id,
              access.identity,
            )
            .catch(() => undefined);
      }
    }),
  );
  router.get(
    "/businesses/:businessId/orders/:orderId/documents/:documentId/download",
    route(async (req, res, service, access) => {
      const { businessId, orderId } = ids(req),
        doc = await service.store.download(
          businessId,
          orderId,
          printIdSchema.parse(req.params.documentId),
          access,
        );
      const bytes = service.store instanceof PrintDocumentSecurityStore?await service.store.secureDocumentBytes(service.storage,businessId,orderId,doc.id,access):await service.storage.get(
        doc.storage_key,
        PRINT_LIMITS.fileBytes,
      );
      if (printDigest(bytes) !== doc.sha256)
        throw new PrintRuleError("STORED_FILE_HASH_MISMATCH");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="document.${doc.mime_type === "application/pdf" ? "pdf" : doc.mime_type === "image/jpeg" ? "jpg" : "png"}"`,
      );
      res.setHeader("Content-Security-Policy", "sandbox; default-src 'none'");
      res.type(doc.mime_type).send(bytes);
    }),
  );
  router.get("/businesses/:businessId/orders/:orderId/documents/:documentId/security",route(async(req,res,service,access)=>{
    if(!(service.store instanceof PrintDocumentSecurityStore))throw new PrintRuleError("DOCUMENT_SECURITY_NOT_CONFIGURED");
    const {businessId,orderId}=ids(req);res.json(await service.store.documentSecurity(businessId,orderId,printIdSchema.parse(req.params.documentId),access));
  }));
  router.get("/businesses/:businessId/orders/:orderId/documents/:documentId/preview/:page",route(async(req,res,service,access)=>{
    if(!(service.store instanceof PrintDocumentSecurityStore))throw new PrintRuleError("DOCUMENT_SECURITY_NOT_CONFIGURED");
    const {businessId,orderId}=ids(req);if(!/^[1-9][0-9]{0,2}$/.test(req.params.page as string))throw new PrintRuleError("INVALID_DOCUMENT_PAGE");
    const bytes=await service.store.secureDocumentBytes(service.storage,businessId,orderId,printIdSchema.parse(req.params.documentId),access,Number(req.params.page));
    if(service.store instanceof PrintReviewStore){const receipt=await service.store.issuePreviewReceipt(businessId,orderId,printIdSchema.parse(req.params.documentId),Number(req.params.page),access,printDigest(bytes));if(receipt)res.setHeader("X-GO-Preview-Receipt",Buffer.from(JSON.stringify(receipt)).toString("base64url"));}
    res.setHeader("Content-Security-Policy","sandbox; default-src 'none'");res.setHeader("Referrer-Policy","no-referrer");res.type("image/png").send(bytes);
  }));
  router.delete(
    "/businesses/:businessId/orders/:orderId/documents/:documentId",
    route(async (req, res, service, access) => {
      const { businessId, orderId } = ids(req);
      await service.store.remove(
        businessId,
        orderId,
        printIdSchema.parse(req.params.documentId),
        access,
      );
      res.sendStatus(204);
    }),
  );
  router.use(
    (error: unknown, req: Request, res: Response, _next: NextFunction) => {
      if (res.headersSent) return;
      const code =
        error instanceof PrintRuleError || error instanceof PrintPricingError
          ? error.code
          : error instanceof ZodError
            ? "INVALID_PRINT_REQUEST"
            : "PRINT_SERVICE_UNAVAILABLE";
      const status = error instanceof ZodError ? 400 : errorStatus(code);
      if (status === 429) res.setHeader("Retry-After", code==="PRINT_DOWNLOAD_BUSY"?"2":"600");
      if (req.method === "PUT") {
        res.setHeader("Connection", "close");
        res.once("finish", () => req.destroy());
      }
      res.status(status).json({ code });
    },
  );
  return router;
}

export async function runPrintCleanup(
  store: PrintStore,
  storage: PrintStorage,
  businessId: string,
  limit = 20,
) {
  printIdSchema.parse(businessId);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100)
    throw new PrintRuleError("INVALID_CLEANUP_LIMIT");
  let removed = 0,
    failed = 0;
  for (let index = 0; index < limit; index++) {
    const object = await store.claimCleanup(businessId);
    if (!object) break;
    let success = false;
    try {
      await storage.delete(object.key);
      success = true;
      removed++;
    } catch {
      failed++;
    }
    await store.finishCleanup(businessId, object, success);
  }
  return { removed, failed };
}

export function startPrintCleanupWorker(runtime:PrintRuntime,businesses:string[],intervalMs=30000) {
  businesses.forEach(id=>printIdSchema.parse(id));
  if(!Number.isInteger(intervalMs)||intervalMs<1000||intervalMs>60000)throw new PrintRuleError("INVALID_CLEANUP_INTERVAL");
  let active:Promise<void>|null=null,stopped=false;
  const tick=()=>{
    if(active||stopped)return;
    active=(async()=>{for(const business of businesses){
      if(runtime.store instanceof PrintOperationsStore)await runtime.store.sweepTemporary(business);
      if(runtime.store instanceof PrintDocumentSecurityStore)await runtime.store.sweepDocumentSecurity(business);
      await runPrintCleanup(runtime.store,runtime.storage,business);
    }})().catch(()=>{console.warn("[GO Print] Temporary cleanup requires attention.");}).finally(()=>{active=null;});
  };
  const timer=setInterval(tick,intervalMs);timer.unref();tick();
  return {async stop(){stopped=true;clearInterval(timer);await active;}};
}
