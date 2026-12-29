import { existsSync, readFileSync } from "node:fs";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

/** Hands the made-up accounts from scripts/demo.mjs to the page. Dev server only. */
const demo: Plugin = {
  name: "demo-accounts",
  apply: "serve",
  configureServer(server) {
    server.middlewares.use("/__demo/accounts", (_req, res) => {
      const f = new URL(".demo/accounts.json", import.meta.url);
      res.setHeader("Content-Type", "application/json");
      if (!existsSync(f)) return void res.writeHead(404).end("null");
      const all = JSON.parse(readFileSync(f, "utf8")) as Record<string, { token: string; label: string }>;
      res.end(JSON.stringify(Object.fromEntries(Object.entries(all).map(([k, { token, label }]) => [k, { token, label }]))));
    });
  },
};

export default defineConfig({
  plugins: [react(), demo],
  server: {
    port: Number(process.env.PORT ?? 5190),
    strictPort: true,
    host: "127.0.0.1",
    // The backend has no CORS setup, so the page asks its own address and Vite passes it on.
    proxy: { "/api": { target: process.env.API ?? "http://127.0.0.1:8000", rewrite: (p) => p.replace(/^\/api/, "") } },
  },
});
