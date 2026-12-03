import pg from "pg";

// No global DATABASE_URL import or connection at module load. This pool is
// exclusively for GO Print; callers must switch to the scoped backend role.
export function createPrintPool(connectionString: string) {
  const pool = new pg.Pool({ connectionString, max: 4, connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000, application_name: "go-print-api" });
  pool.on("error", () => console.warn("[GO Print] Database connection unavailable."));
  return pool;
}
