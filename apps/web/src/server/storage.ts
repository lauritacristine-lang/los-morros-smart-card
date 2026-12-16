import "server-only";
import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { repoRoot } from "@fro/db";
import { AppError } from "@fro/core";

const TYPES: Record<string, { ext: string; magic: (b: Buffer) => boolean }> = {
  "image/jpeg": { ext: "jpg", magic: (b) => b[0] === 0xff && b[1] === 0xd8 },
  "image/png": { ext: "png", magic: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  "image/webp": { ext: "webp", magic: (b) => b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP" },
};
export const MAX_UPLOAD = 5 * 1024 * 1024;
export const uploadDir = () => process.env.UPLOAD_DIR ?? (process.env.DATA_DIR ? path.join(process.env.DATA_DIR, "uploads") : path.join(repoRoot(), "uploads"));

/** Guarda una imagen validando tipo real (bytes mágicos) y tamaño. Devuelve la URL pública. */
export async function saveImage(file: File, organizationId: string) {
  const t = TYPES[file.type];
  if (!t) throw new AppError("VALIDATION_ERROR", "Formato no permitido. Usa JPG, PNG o WebP");
  if (file.size > MAX_UPLOAD) throw new AppError("VALIDATION_ERROR", "La imagen pesa más de 5 MB");
  const buf = Buffer.from(await file.arrayBuffer());
  if (!t.magic(buf)) throw new AppError("VALIDATION_ERROR", "El archivo no es una imagen válida");
  const name = `${organizationId.slice(0, 8)}-${randomBytes(12).toString("hex")}.${t.ext}`;
  await fs.mkdir(uploadDir(), { recursive: true });
  await fs.writeFile(path.join(uploadDir(), name), buf);
  return `/files/${name}`;
}
