/* Reinicio solo cuando SiteGround ya preparó una versión nueva.
 *
 * SiteGround guarda cada despliegue en .nodeapp/<release>/ y apunta .nodeapp/latest a la última.
 * Varias veces el despliegue terminó COMPLETADO pero el proceso de Node viejo siguió vivo sirviendo
 * la compilación anterior: ni "Reiniciar" ni el despliegue lo cerraban (ticket 5195877).
 * Cuando soporte lo cerró a mano, SiteGround arrancó la versión nueva solo.
 *
 * Este vigilante hace eso mismo desde adentro: cada 30 s compara la carpeta desde la que corre el
 * proceso con la que marca .nodeapp/latest. Si latest ya es otra y esa compilación está completa,
 * el proceso se cierra para que SiteGround arranque la nueva. Fuera de SiteGround (local, sin
 * .nodeapp) no hace nada. Para apagarlo: RELEASE_WATCH=false.
 *
 * "Completa" = tiene .next/BUILD_ID donde lo esperamos, o latest ya lleva `settleMs` (3 min) apuntando
 * a esa carpeta. Lo segundo hace falta porque en SiteGround (2026-12-23) el vigilante vio la versión
 * nueva y no encontró BUILD_ID en esa ruta, así que no se cerró; SiteGround solo mueve latest cuando el
 * despliegue terminó, y cerrar el proceso a mano siempre arrancó bien la nueva. */
import fs from "node:fs";
import path from "node:path";

export type ReleaseInfo = { root: string; release: string; latestLink: string };

/** Busca, subiendo desde `dir`, la carpeta de release: la que tiene al lado un `latest` que es enlace. */
export function findRelease(dir: string): ReleaseInfo | null {
  let cur = safeReal(dir);
  if (!cur) return null;
  for (let i = 0; i < 8; i++) {
    const parent = path.dirname(cur);
    if (parent === cur) return null;
    const latestLink = path.join(parent, "latest");
    if (isSymlink(latestLink) && path.basename(cur) !== "latest") return { root: parent, release: cur, latestLink };
    cur = parent;
  }
  return null;
}

/** Carpeta real a la que apunta latest, o null si no se puede leer. */
export function latestRelease(info: ReleaseInfo): string | null {
  return safeReal(info.latestLink);
}

/** Hay una versión más nueva lista: latest apunta a otra carpeta y su compilación de Next está completa. */
export function newerReleaseReady(info: ReleaseInfo): string | null {
  const latest = latestRelease(info);
  if (!latest || latest === info.release) return null;
  return hasBuild(latest) ? latest : null;
}

/** La compilación vive en apps/web/.next (monorepo); .next en la raíz por si algún día se compila ahí. */
function hasBuild(dir: string) {
  return [path.join(dir, "apps", "web", ".next", "BUILD_ID"), path.join(dir, ".next", "BUILD_ID")].some((f) => fs.existsSync(f));
}

/** Estado del vigilante para /api/v1/health (compartido entre módulos del mismo proceso). */
export type WatchState = { running: boolean; lastCheck: string | null; pending: string | null; pendingSince: string | null; buildFound: boolean | null };
const G = globalThis as unknown as { __froWatchState?: WatchState };
export function watchState(): WatchState {
  return G.__froWatchState ?? { running: false, lastCheck: null, pending: null, pendingSince: null, buildFound: null };
}

export function startReleaseWatch(opts: { intervalMs?: number; graceMs?: number; settleMs?: number; exit?: (code: number) => void } = {}) {
  if (process.env.RELEASE_WATCH === "false") return null;
  const info = findRelease(process.cwd());
  if (!info) return null;
  const { intervalMs = 30_000, graceMs = 60_000, settleMs = 180_000, exit = (c) => process.exit(c) } = opts;
  const startedAt = Date.now();
  const state: WatchState = { running: true, lastCheck: null, pending: null, pendingSince: null, buildFound: null };
  G.__froWatchState = state;
  let pending: { dir: string; since: number } | null = null;
  console.log(`[release-watch] corriendo desde ${path.basename(info.release)}; vigilo ${path.basename(path.dirname(info.latestLink))}/latest`);
  const timer = setInterval(() => {
    const now = Date.now();
    state.lastCheck = new Date(now).toISOString();
    const latest = latestRelease(info);
    if (!latest || latest === info.release) { pending = null; Object.assign(state, { pending: null, pendingSince: null, buildFound: null }); return; }
    if (pending?.dir !== latest) {
      pending = { dir: latest, since: now };
      console.log(`[release-watch] latest ya apunta a ${path.basename(latest)}`);
    }
    const built = hasBuild(latest);
    Object.assign(state, { pending: path.basename(latest), pendingSince: new Date(pending.since).toISOString(), buildFound: built });
    if (now - startedAt < graceMs) return;
    if (!built && now - pending.since < settleMs) return;
    console.log(`[release-watch] versión nueva lista (${path.basename(latest)}, ${built ? "con BUILD_ID" : `latest estable ${Math.round((now - pending.since) / 1000)} s`}); cierro este proceso (${path.basename(info.release)}) para que arranque la nueva`);
    clearInterval(timer);
    state.running = false;
    exit(0);
  }, intervalMs);
  timer.unref();
  return { info, stop: () => clearInterval(timer) };
}

/** Para /api/v1/health: nombre (sin ruta) de la release que corre y de la que marca latest. */
export function releaseNames(): { release: string | null; latest: string | null } {
  const info = findRelease(process.cwd());
  if (!info) return { release: null, latest: null };
  const latest = latestRelease(info);
  return { release: path.basename(info.release), latest: latest ? path.basename(latest) : null };
}

function safeReal(p: string) {
  try { return fs.realpathSync(p); } catch { return null; }
}
function isSymlink(p: string) {
  try { return fs.lstatSync(p).isSymbolicLink(); } catch { return false; }
}
