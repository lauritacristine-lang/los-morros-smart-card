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
const VIDEO_TYPES: Record<string, { ext: string; magic: (b: Buffer) => boolean }> = {
  "video/mp4": { ext: "mp4", magic: (b) => b.subarray(4, 8).toString() === "ftyp" },
  "video/quicktime": { ext: "mov", magic: (b) => b.subarray(4, 8).toString() === "ftyp" },
  "video/webm": { ext: "webm", magic: (b) => b.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])) },
};
const FONT_TYPES: Record<string, (b: Buffer) => boolean> = {
  ttf: (b) => b.subarray(0, 4).equals(Buffer.from([0x00, 0x01, 0x00, 0x00])) || b.subarray(0, 4).toString() === "true",
  otf: (b) => b.subarray(0, 4).toString() === "OTTO",
  woff: (b) => b.subarray(0, 4).toString() === "wOFF",
  woff2: (b) => b.subarray(0, 4).toString() === "wOF2",
};
export const MAX_FONT = 2 * 1024 * 1024;
/** ¿El archivo es una fuente? Los navegadores no siempre mandan el tipo correcto, así que se mira la extensión. */
export const isFontFile = (file: File) => /\.(ttf|otf|woff2?)$/i.test(file.name) || file.type.startsWith("font/");
export const MAX_UPLOAD = 5 * 1024 * 1024;
export const MAX_VIDEO = 30 * 1024 * 1024;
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

/** Guarda un video corto del plato (MP4, MOV del iPhone o WebM, máx. 30 MB) validando los bytes reales. */
export async function saveVideo(file: File, organizationId: string) {
  const t = VIDEO_TYPES[file.type];
  if (!t) throw new AppError("VALIDATION_ERROR", "Formato no permitido. Usa MP4, MOV o WebM");
  if (file.size > MAX_VIDEO) throw new AppError("VALIDATION_ERROR", "El video pesa más de 30 MB. Usa uno más corto");
  const buf = Buffer.from(await file.arrayBuffer());
  if (!t.magic(buf)) throw new AppError("VALIDATION_ERROR", "El archivo no es un video válido");
  const name = `${organizationId.slice(0, 8)}-${randomBytes(12).toString("hex")}.${t.ext}`;
  await fs.mkdir(uploadDir(), { recursive: true });
  await fs.writeFile(path.join(uploadDir(), name), buf);
  return `/files/${name}`;
}

/** Guarda una tipografía de la marca (TTF, OTF, WOFF o WOFF2, máx. 2 MB) validando los bytes reales, no la extensión. */
export async function saveFont(file: File, organizationId: string) {
  if (file.size > MAX_FONT) throw new AppError("VALIDATION_ERROR", "La tipografía pesa más de 2 MB");
  const buf = Buffer.from(await file.arrayBuffer());
  const ext = Object.keys(FONT_TYPES).find((k) => FONT_TYPES[k](buf));
  if (!ext) throw new AppError("VALIDATION_ERROR", "El archivo no es una tipografía válida. Usa TTF, OTF, WOFF o WOFF2");
  const name = `${organizationId.slice(0, 8)}-${randomBytes(12).toString("hex")}.${ext}`;
  await fs.mkdir(uploadDir(), { recursive: true });
  await fs.writeFile(path.join(uploadDir(), name), buf);
  return `/files/${name}`;
}
