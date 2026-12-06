import { Router } from "express";
import { createDevPickupRepositoryProvider } from '../lib/pickupRuntime';
import { PickupError } from "@workspace/api-zod";
import {
  requireAdmin,
  requireAdminPermission,
} from "../middleware/requireAdmin";
import {
  createPickupService,
  type PickupRepository,
  type PickupOperation,
} from "../lib/pickupService";

/** Internal DEV pilot only. Default provider requires the exact approved schema protocol and DEV target.
 * No environment flag can activate a simulated store. Central application/activation remain separately approved.
 */
export function createPickupRouter(source?: PickupRepository | ((authorization:string)=>Promise<PickupRepository|undefined>)) {
  const router = Router();
  router.use(requireAdmin, requireAdminPermission("development"));
  router.use((_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  router.use(async(req,res,next)=>{
    try{res.locals.pickupRepository=typeof source==='function'?await source(req.header('authorization')!):source;}
    catch{res.locals.pickupRepository=undefined;}next();
  });
  router.get("/capabilities", (_req, res) => {
    const repository=res.locals.pickupRepository as PickupRepository|undefined;
    return res.json({
      version: 1,
      available: !!repository,
      ...(!repository
        ? {
            reason:
              "La recogida está pendiente de conectar al almacenamiento común autorizado. El envío central aún no está disponible.",
          }
        : {}),
    });
  });
  router.use(async (req, res, next) => {
    const repository=res.locals.pickupRepository as PickupRepository|undefined;
    if (!repository) {
      res.status(503).json({
        code: "PICKUP_PERSISTENCE_PENDING",
        error:
          "El envío central de encargos aún no está habilitado. Conserva el borrador.",
      });
      return;
    }
    try {
      const actor = await repository.actor(req.header("authorization")!);
      if (actor.userId !== res.locals.adminUserId) {
        res
          .status(403)
          .json({ code: "FORBIDDEN", error: "La sesión ha cambiado." });
        return;
      }
      res.locals.pickupActor = actor;
      next();
    } catch {
      res.status(403).json({
        code: "FORBIDDEN",
        error: "No se pudo comprobar el acceso a recogida.",
      });
    }
  });
  router.get("/", async (_req, res) => {
    try {
      res.json(
        await createPickupService(res.locals.pickupRepository).read(res.locals.pickupActor),
      );
    } catch {
      res.status(503).json({
        code: "PICKUP_READ_FAILED",
        error: "No se pudieron recuperar los encargos. Reintenta.",
      });
    }
  });
  router.post('/quote',async(req,res)=>{
    const repository=res.locals.pickupRepository as PickupRepository;
    if(!repository.quote){res.status(503).json({code:'CATALOG_PICKUP_QUOTE_UNAVAILABLE',error:'El catálogo de recogida no está disponible.'});return;}
    try{res.json(await repository.quote(res.locals.pickupActor,req.body?.businessId,req.body?.line,req.body?.startsAt));}
    catch(error){res.status(error instanceof PickupError?400:503).json({code:error instanceof PickupError?error.code:'CATALOG_PICKUP_QUOTE_UNAVAILABLE',
      error:error instanceof PickupError?error.message:'No se pudieron comprobar las opciones del catálogo.'});}
  });
  router.post("/", async (req, res) => {
    try {
      res.json(
        await createPickupService(res.locals.pickupRepository).execute(
          res.locals.pickupActor,
          req.body as PickupOperation,
        ),
      );
    } catch (error) {
      const code =
        error instanceof PickupError ? error.code : "PICKUP_SAVE_UNCONFIRMED";
      const status =
        code === "FORBIDDEN"
          ? 403
          : [
                "REVISION_CONFLICT",
                "CAPACITY_FULL",
                "ORDER_EXISTS",
                "IDEMPOTENCY_CONFLICT",
              ].includes(code)
            ? 409
            : error instanceof PickupError
              ? 400
              : 503;
      res.status(status).json({
        code,
        error:
          error instanceof PickupError
            ? error.message
            : "No se pudo confirmar el envío. Conserva el borrador y reintenta con la misma referencia.",
      });
    }
  });
  return router;
}
export default createPickupRouter(createDevPickupRepositoryProvider());
