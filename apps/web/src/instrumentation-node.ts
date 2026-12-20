import { createOutboxRunner } from "@fro/core";
import { db } from "./server/db";

const g = globalThis as unknown as { __froOutbox?: boolean };
if (process.env.WORKER_IN_APP !== "false" && !g.__froOutbox) {
  g.__froOutbox = true;
  db().then((d) => createOutboxRunner(d).start()).catch((e) => console.error("[outbox] no arrancó:", e));
}
