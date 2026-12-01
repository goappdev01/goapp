import express, { type Express, type ErrorRequestHandler } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";

const app: Express = express();

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(cors());
app.use("/api/booking-assistant/transcribe", express.json({ limit: "8mb" }));
app.use("/api/central-assistant/transcribe", express.json({ limit: "8mb" }));
app.use("/api/supabase/boards", express.json({ limit: "2mb" }));
app.use("/api/supabase/shopping", express.json({ limit: "5mb" }));
// Match the existing 5 MiB document limit AFTER Base64 encoding, before the smaller document-store parser.
app.use(/^\/api\/supabase\/admin\/business-documents\/(?:legacy|[0-9a-f-]{36})\/catalog-import\/(?:extract|ai\/interpret)$/i, express.json({limit:"7mb"}));
app.use("/api/supabase/admin/business-documents", express.json({ limit: "5mb" }));
// Solo los documentos de alta admiten el cuerpo base64; el resto conserva el límite general.
app.use("/api/supabase/manage/trial/documents", express.json({ limit: "7mb" }));
app.use(/^\/api\/supabase\/manage\/businesses\/[0-9a-f-]{36}\/catalog-import\/extract$/i, express.json({ limit: "7mb" }));
app.use(/^\/api\/supabase\/manage\/businesses\/[0-9a-f-]{36}\/catalog-import\/ai\/interpret$/i, express.json({ limit: "7mb" }));
app.use(/^\/api\/supabase\/manage\/businesses\/[0-9a-f-]{36}\/catalog-photos$/i, express.json({ limit: "1500kb" }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use("/api", router);

const handleError: ErrorRequestHandler = (error, _req, res, _next) => {
  if(error?.type==="entity.too.large"&&/\/catalog-import\//.test(_req.originalUrl)){
    res.status(413).json({code:"CATALOG_FILE_TOO_LARGE",error:"El archivo supera el límite de importación de 5 MB. Prueba una imagen más pequeña."});return;
  }
  const status = error?.type === "entity.parse.failed" ? 400 : 502;
  res.status(status).json({ error: status === 400 ? "Invalid JSON" : "No se pudo conectar con el servicio. Intenta de nuevo." });
};
app.use(handleError);

export default app;
