import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
export default defineConfig({
  root: import.meta.dirname,
  plugins: [react()],
  resolve: { alias: { "@workspace/api-zod/go-print": path.resolve(import.meta.dirname,"../../lib/api-zod/src/go-print/index.ts") } },
  server: { host: "127.0.0.1", port: 5185, strictPort: true,
    proxy: { "/api": "http://127.0.0.1:3185" } },
  preview: { host: "127.0.0.1", port: 5185, strictPort: true },
  build: { outDir: "dist", emptyOutDir: true }
});
