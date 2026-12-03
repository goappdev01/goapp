import type { Router, Request, Response } from "express";
import type { PrintRuntime } from "./router";
import type { PrintAccess } from "./store";
import {
  printIdSchema,
  PRINT_LIMITS,
  PrintRuleError,
} from "@workspace/api-zod/go-print";
import { PrintOperationsStore } from "./operations-store";
import { printDigest } from "./files";
import { PrintDocumentSecurityStore } from "./document-security-store";
type Handler = (
  req: Request,
  res: Response,
  runtime: PrintRuntime,
  access: PrintAccess,
) => Promise<void>;
export function mountPrintOperations(
  router: Router,
  route: (handler: Handler) => any,
) {
  const store = (runtime: PrintRuntime) => {
    if (!(runtime.store instanceof PrintOperationsStore))
      throw new PrintRuleError("PRINT_OPERATIONS_NOT_CONFIGURED");
    return runtime.store;
  };
  const ids = (req: Request) => ({
    business: printIdSchema.parse(req.params.businessId),
    order: printIdSchema.parse(req.params.orderId),
  });
  router.get(
    "/shops/:slug/products",
    route(async (req, res, runtime) => {
      res.json(
        await store(runtime).publicOperations(req.params.slug as string),
      );
    }),
  );
  router.get(
    "/businesses/:businessId/operations",
    route(async (req, res, runtime, access) => {
      res.json(
        await store(runtime).operations(
          printIdSchema.parse(req.params.businessId),
          access.identity,
        ),
      );
    }),
  );
  router.put(
    "/businesses/:businessId/operations",
    route(async (req, res, runtime, access) => {
      res.json(
        await store(runtime).saveOperations(
          printIdSchema.parse(req.params.businessId),
          req.body,
          access.identity,
        ),
      );
    }),
  );
  router.post(
    "/businesses/:businessId/agents",
    route(async (req, res, runtime, access) => {
      res
        .status(201)
        .json(
          await store(runtime).registerAgent(
            printIdSchema.parse(req.params.businessId),
            req.body,
            access.identity,
          ),
        );
    }),
  );
  router.post(
    "/businesses/:businessId/agents/:agentId/capabilities",
    route(async (req, res, runtime) => {
      res.json(
        await store(runtime).reportCapabilities(
          printIdSchema.parse(req.params.businessId),
          printIdSchema.parse(req.params.agentId),
          req.header("x-go-print-agent-token"),
          req.body,
        ),
      );
    }),
  );
  router.post(
    "/businesses/:businessId/printers/refresh",
    route(async (req, res, r, a) => {
      res.json(
        await store(r).refreshDevices(
          printIdSchema.parse(req.params.businessId),
          a.identity,
        ),
      );
    }),
  );
  router.post(
    "/businesses/:businessId/printers/check",
    route(async (req, res, r, a) => {
      res.json(
        await store(r).requestPrinterCheck(
          printIdSchema.parse(req.params.businessId),
          req.body,
          a.identity,
        ),
      );
    }),
  );
  router.get(
    "/businesses/:businessId/agents/:agentId/configuration",
    route(async (req, res, r) => {
      res.json(
        await store(r).agentConfiguration(
          printIdSchema.parse(req.params.businessId),
          printIdSchema.parse(req.params.agentId),
          req.header("x-go-print-agent-token"),
        ),
      );
    }),
  );
  router.post(
    "/businesses/:businessId/agents/:agentId/inventory",
    route(async (req, res, r) => {
      res.json(
        await store(r).reportInventory(
          printIdSchema.parse(req.params.businessId),
          printIdSchema.parse(req.params.agentId),
          req.header("x-go-print-agent-token"),
          req.body,
        ),
      );
    }),
  );
  router.post(
    "/businesses/:businessId/agents/:agentId/check",
    route(async (req, res, r) => {
      res.json(
        await store(r).reportPrinterCheck(
          printIdSchema.parse(req.params.businessId),
          printIdSchema.parse(req.params.agentId),
          req.header("x-go-print-agent-token"),
          req.body,
        ),
      );
    }),
  );
  router.post(
    "/businesses/:businessId/agents/:agentId/next",
    route(async (req, res, runtime) => {
      res.json(
        await store(runtime).nextJob(
          printIdSchema.parse(req.params.businessId),
          printIdSchema.parse(req.params.agentId),
          req.header("x-go-print-agent-token"),
        ),
      );
    }),
  );
  router.post(
    "/businesses/:businessId/agents/:agentId/report",
    route(async (req, res, runtime) => {
      res.json(
        await store(runtime).reportJob(
          printIdSchema.parse(req.params.businessId),
          printIdSchema.parse(req.params.agentId),
          req.header("x-go-print-agent-token"),
          req.body,
        ),
      );
    }),
  );
  router.get(
    "/businesses/:businessId/agents/:agentId/jobs/:jobId/document",
    route(async (req, res, runtime) => {
      const doc = await store(runtime).jobDocument(
        printIdSchema.parse(req.params.businessId),
        printIdSchema.parse(req.params.agentId),
        printIdSchema.parse(req.params.jobId),
        req.header("x-go-print-agent-token"),
        req.header("x-go-print-lease"),
      );
      const bytes = runtime.store instanceof PrintDocumentSecurityStore?await runtime.store.readIntegrityBytes(runtime.storage,req.params.businessId as string,doc.order_id,doc.document_id,doc.storage_key,doc.sha256,doc.size_bytes,PRINT_LIMITS.fileBytes):await runtime.storage.get(
        doc.storage_key,
        PRINT_LIMITS.fileBytes,
      );
      if(doc.source_key){
        const source=runtime.store instanceof PrintDocumentSecurityStore?await runtime.store.readIntegrityBytes(runtime.storage,req.params.businessId as string,doc.order_id,doc.document_id,doc.source_key,doc.source_sha256!,undefined,PRINT_LIMITS.fileBytes):await runtime.storage.get(doc.source_key,PRINT_LIMITS.fileBytes),same=printDigest(source)===doc.source_sha256;source.fill(0);
        if(!same){if(runtime.store instanceof PrintDocumentSecurityStore)await runtime.store.invalidateIntegrity(req.params.businessId as string,doc.order_id,doc.document_id);bytes.fill(0);throw new PrintRuleError("DOCUMENT_INTEGRITY_FAILED");}
      }
      if (printDigest(bytes) !== doc.sha256) {
        if(runtime.store instanceof PrintDocumentSecurityStore)await runtime.store.invalidateIntegrity(req.params.businessId as string,doc.order_id,doc.document_id);
        bytes.fill(0);
        throw new PrintRuleError("STORED_FILE_HASH_MISMATCH");
      }
      // Recheck the same scoped lease after storage I/O, including revocation,
      // configuration and artifact integrity state. Never renew the grant here.
      await store(runtime).jobDocument(printIdSchema.parse(req.params.businessId),printIdSchema.parse(req.params.agentId),printIdSchema.parse(req.params.jobId),req.header("x-go-print-agent-token"),req.header("x-go-print-lease"));
      res.type("application/octet-stream").send(bytes);
    }),
  );
  router.post(
    "/businesses/:businessId/immediate/drafts",
    route(async (req, res, runtime, access) => {
      const result = await store(runtime).createImmediate(
        printIdSchema.parse(req.params.businessId),
        req.body,
        access.identity,
      );
      const { customer_id: _customer, ...order } = result.order;
      res.status(201).json({ ...result, order });
    }),
  );
  router.get(
    "/businesses/:businessId/immediate/:orderId",
    route(async (req, res, runtime, access) => {
      const { business, order } = ids(req);
      const value = await store(runtime).immediateView(business, order, access);
      const {
        customer_id: _customer,
        business_id: _business,
        ...publicOrder
      } = value.order;
      res.json({ ...value, order: publicOrder });
    }),
  );
  router.post(
    "/businesses/:businessId/immediate/:orderId/submit",
    route(async (req, res, runtime, access) => {
      const { business, order } = ids(req);
      res.json(
        await store(runtime).submitImmediate(business, order, req.body, access),
      );
    }),
  );
  router.post(
    "/businesses/:businessId/immediate/:orderId/selection",
    route(async (req, res, runtime, access) => {
      const { business, order } = ids(req);
      res.json(
        await store(runtime).updateImmediateSelection(
          business,
          order,
          req.body,
          access,
        ),
      );
    }),
  );
  router.post(
    "/businesses/:businessId/immediate/:orderId/abandon",
    route(async (req, res, runtime, access) => {
      const { business, order } = ids(req);
      res.json(await store(runtime).abandonImmediate(business, order, access));
    }),
  );
  router.post(
    "/businesses/:businessId/orders/:orderId/dispatch/plan",
    route(async (req, res, runtime, access) => {
      const { business, order } = ids(req);
      res.json(
        await store(runtime).dispatchPlan(
          business,
          order,
          req.body,
          access.identity,
        ),
      );
    }),
  );
  router.post(
    "/businesses/:businessId/orders/:orderId/dispatch/print",
    route(async (req, res, runtime, access) => {
      const { business, order } = ids(req);
      res.json(
        await store(runtime).dispatch(
          business,
          order,
          req.body,
          access.identity,
        ),
      );
    }),
  );
}
