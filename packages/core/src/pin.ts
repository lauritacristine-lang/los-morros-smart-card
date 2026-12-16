import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

export function hashPin(pin: string) {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${scryptSync(pin, salt, 32).toString("hex")}`;
}
export function verifyPin(pin: string | undefined, stored: string | null) {
  if (!pin || !stored) return false;
  const [s, h] = stored.split(":");
  const a = scryptSync(pin, Buffer.from(s, "hex"), 32);
  const b = Buffer.from(h, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}
