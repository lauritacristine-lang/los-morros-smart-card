import { execSync } from "node:child_process";

/** Commit y hora de la compilación, para que /api/v1/health diga qué versión está corriendo. */
const commit = (() => {
  try { return execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch { return "desconocido"; }
})();

/** @type {import("next").NextConfig} */
const config = {
  transpilePackages: ["@fro/db", "@fro/core", "@fro/integrations"],
  serverExternalPackages: ["@electric-sql/pglite", "postgres"],
  poweredByHeader: false,
  env: { APP_COMMIT: commit, APP_BUILT_AT: new Date().toISOString() },
  async headers() {
    return [{
      source: "/(.*)",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    }, {
      // La caché dinámica de SiteGround (nginx) guardaba respuestas de la API y de las páginas públicas:
      // el menú, los pedidos o el estado de una mesa se veían atrasados. Estas rutas nunca se guardan.
      source: "/:dir(api|d|t|c|card|m)/:path*",
      headers: [{ key: "Cache-Control", value: "private, no-store, no-cache, max-age=0, must-revalidate" }],
    }];
  },
};
export default config;
