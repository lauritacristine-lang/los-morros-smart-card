/* Al arrancar el servidor: procesa la cola de eventos (GHL, WhatsApp) dentro de la app web.
 * Así basta un solo proyecto Node.js en SiteGround. Para usar el worker aparte: WORKER_IN_APP=false. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") await import("./instrumentation-node");
}
