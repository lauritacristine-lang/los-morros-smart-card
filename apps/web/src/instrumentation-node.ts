import { createOutboxRunner } from "@fro/core";
import { db } from "./server/db";
import { startReleaseWatch } from "./server/release-watch";

const g = globalThis as unknown as { __froOutbox?: boolean; __froReleaseWatch?: boolean };
if (process.env.WORKER_IN_APP !== "false" && !g.__froOutbox) {
  g.__froOutbox = true;
  db().then((d) => createOutboxRunner(d).start()).catch((e) => console.error("[outbox] no arrancó:", e));
}
// En SiteGround: si ya hay una versión nueva desplegada y este proceso sigue con la vieja, se cierra solo.
if (!g.__froReleaseWatch) {
  g.__froReleaseWatch = true;
  startReleaseWatch();
}
