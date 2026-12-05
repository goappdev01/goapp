import { Router } from "express";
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

/** Internal pilot only. Supplying a repository requires the agreed #932 adapter and Nelson's persistence approval.
 * No environment flag can activate a simulated or temporary store. Production is not deployed by this mission.
 */
export function createPickupRouter(repository?: PickupRepository) {
  const router = Router();
  router.use(requireAdmin, requireAdminPermission("development"));
  router.use((_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  router.get("/capabilities", (_req, res) =>
    res.json({
      version: 1,
      available: !!repository,
      ...(!repository
        ? {
            reason:
              "La recogida está pendiente de conectar al almacenamiento común autorizado. El envío central aún no está disponible.",
          }
        : {}),
    }),
  );
  router.use(async (req, res, next) => {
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
        await createPickupService(repository!).read(res.locals.pickupActor),
      );
    } catch {
      res.status(503).json({
        code: "PICKUP_READ_FAILED",
        error: "No se pudieron recuperar los encargos. Reintenta.",
      });
    }
  });
  router.post("/", async (req, res) => {
    try {
      res.json(
        await createPickupService(repository!).execute(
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
export default createPickupRouter();
