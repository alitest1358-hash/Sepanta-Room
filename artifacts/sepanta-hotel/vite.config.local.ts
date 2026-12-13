/**
 * Local (non-Replit) dev config.
 *
 * The stock vite.config.ts depends on Replit-only env vars (PORT, BASE_PATH)
 * and Replit-only plugins. This config keeps the same aliases and build
 * output but runs anywhere:
 *
 *   PORT=3000 pnpm exec vite --config vite.config.local.ts
 *
 * It also proxies /api to the local API server so the browser can talk to
 * Express without any CORS setup.
 */
import path from "path";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

const port = Number(process.env.PORT ?? 3000);
const apiTarget = process.env.API_PROXY_TARGET ?? "http://127.0.0.1:5000";

export default defineConfig({
  base: "/",
  plugins: [react(), tailwindcss({ optimize: false })],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      "@assets": path.resolve(import.meta.dirname, "..", "..", "attached_assets"),
    },
    dedupe: ["react", "react-dom"],
  },
  root: path.resolve(import.meta.dirname),
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true,
  },
  server: {
    port,
    strictPort: true,
    host: "0.0.0.0",
    allowedHosts: true,
    fs: { strict: false },
    proxy: {
      "/api": {
        target: apiTarget,
        changeOrigin: true,
      },
    },
  },
  preview: {
    port,
    host: "0.0.0.0",
    allowedHosts: true,
  },
});
