import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { findRelease, newerReleaseReady, startReleaseWatch } from "../../apps/web/src/server/release-watch";

/* Arma la estructura de SiteGround: .nodeapp/<release>/apps/web/.next/BUILD_ID y .nodeapp/latest -> release */
let base: string;
const mkRelease = (name: string, built = true) => {
  const dir = path.join(base, ".nodeapp", name);
  fs.mkdirSync(path.join(dir, "apps", "web", ".next"), { recursive: true });
  if (built) fs.writeFileSync(path.join(dir, "apps", "web", ".next", "BUILD_ID"), name);
  return fs.realpathSync(dir);
};
const pointLatest = (name: string) => {
  const link = path.join(base, ".nodeapp", "latest");
  fs.rmSync(link, { force: true });
  fs.symlinkSync(name, link);
};

beforeEach(() => { base = fs.mkdtempSync(path.join(os.tmpdir(), "release-watch-")); });
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); fs.rmSync(base, { recursive: true, force: true }); });

describe("vigilante de versión nueva (SiteGround)", () => {
  it("encuentra la release desde la que corre, también desde una subcarpeta", () => {
    const r1 = mkRelease("r1"); pointLatest("r1");
    expect(findRelease(r1)?.release).toBe(r1);
    expect(findRelease(path.join(r1, "apps", "web"))?.release).toBe(r1);
  });

  it("fuera de SiteGround (sin .nodeapp/latest) no hace nada", () => {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(base, "local-")));
    expect(findRelease(dir)).toBeNull();
  });

  it("no ve versión nueva mientras latest apunte a la misma release", () => {
    const r1 = mkRelease("r1"); pointLatest("r1");
    expect(newerReleaseReady(findRelease(r1)!)).toBeNull();
  });

  it("ve la versión nueva cuando latest cambia y su compilación está completa", () => {
    const r1 = mkRelease("r1"); pointLatest("r1");
    const info = findRelease(r1)!;
    mkRelease("r2", false); pointLatest("r2");
    expect(newerReleaseReady(info)).toBeNull(); // todavía sin BUILD_ID: no se cierra a medias
    fs.writeFileSync(path.join(base, ".nodeapp", "r2", "apps", "web", ".next", "BUILD_ID"), "r2");
    expect(newerReleaseReady(info)).toBe(fs.realpathSync(path.join(base, ".nodeapp", "r2")));
  });

  it("se cierra solo después del periodo de gracia cuando hay versión nueva", () => {
    vi.useFakeTimers();
    const r1 = mkRelease("r1"); pointLatest("r1");
    vi.spyOn(process, "cwd").mockReturnValue(r1);
    vi.spyOn(console, "log").mockImplementation(() => {});
    const exit = vi.fn();
    const w = startReleaseWatch({ intervalMs: 1000, graceMs: 5000, exit });
    expect(w).not.toBeNull();
    mkRelease("r2"); pointLatest("r2");
    vi.advanceTimersByTime(3000);
    expect(exit).not.toHaveBeenCalled(); // dentro del periodo de gracia
    vi.advanceTimersByTime(3000);
    expect(exit).toHaveBeenCalledWith(0);
  });

  it("sin BUILD_ID en la nueva, se cierra cuando latest lleva el tiempo de espera sin cambiar", () => {
    vi.useFakeTimers();
    const r1 = mkRelease("r1"); pointLatest("r1");
    vi.spyOn(process, "cwd").mockReturnValue(r1);
    vi.spyOn(console, "log").mockImplementation(() => {});
    const exit = vi.fn();
    startReleaseWatch({ intervalMs: 1000, graceMs: 2000, settleMs: 10_000, exit });
    mkRelease("r2", false); pointLatest("r2");
    vi.advanceTimersByTime(8000);
    expect(exit).not.toHaveBeenCalled(); // latest recién cambió y no hay BUILD_ID: espera
    vi.advanceTimersByTime(4000);
    expect(exit).toHaveBeenCalledWith(0);
  });

  it("si latest vuelve a cambiar, el tiempo de espera empieza de nuevo", () => {
    vi.useFakeTimers();
    const r1 = mkRelease("r1"); pointLatest("r1");
    vi.spyOn(process, "cwd").mockReturnValue(r1);
    vi.spyOn(console, "log").mockImplementation(() => {});
    const exit = vi.fn();
    startReleaseWatch({ intervalMs: 1000, graceMs: 0, settleMs: 10_000, exit });
    mkRelease("r2", false); pointLatest("r2");
    vi.advanceTimersByTime(7000);
    mkRelease("r3", false); pointLatest("r3");
    vi.advanceTimersByTime(7000);
    expect(exit).not.toHaveBeenCalled();
    vi.advanceTimersByTime(4000);
    expect(exit).toHaveBeenCalledWith(0);
  });

  it("RELEASE_WATCH=false lo apaga", () => {
    const r1 = mkRelease("r1"); pointLatest("r1");
    vi.spyOn(process, "cwd").mockReturnValue(r1);
    process.env.RELEASE_WATCH = "false";
    try { expect(startReleaseWatch()).toBeNull(); } finally { delete process.env.RELEASE_WATCH; }
  });
});
