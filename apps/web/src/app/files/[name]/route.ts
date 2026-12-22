import { createReadStream } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { uploadDir } from "@/server/storage";

const MIME: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm", ttf: "font/ttf", otf: "font/otf", woff: "font/woff", woff2: "font/woff2" };
const HEAD = { "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff", "accept-ranges": "bytes" };

/** Sirve fotos, videos y tipografías subidos. Los videos responden por rangos (Range): Safari/iPhone no los reproduce sin eso. */
export async function GET(req: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  const m = /^[a-f0-9-]{8}-[a-f0-9]{24}\.(jpg|png|webp|mp4|mov|webm|ttf|otf|woff2?)$/.exec(name);
  if (!m) return new NextResponse("not found", { status: 404 });
  const file = path.join(uploadDir(), name);
  let size: number;
  try { size = (await fs.stat(file)).size; } catch { return new NextResponse("not found", { status: 404 }); }
  const type = MIME[m[1]];
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
  if (range && (range[1] || range[2])) {
    let start = range[1] ? Number(range[1]) : size - Number(range[2]);
    let end = range[1] && range[2] ? Number(range[2]) : size - 1;
    start = Math.max(0, start); end = Math.min(end, size - 1);
    if (start > end || start >= size) return new NextResponse(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
    const body = Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream;
    return new NextResponse(body, { status: 206, headers: { ...HEAD, "content-type": type, "content-length": String(end - start + 1), "content-range": `bytes ${start}-${end}/${size}` } });
  }
  const body = Readable.toWeb(createReadStream(file)) as ReadableStream;
  return new NextResponse(body, { headers: { ...HEAD, "content-type": type, "content-length": String(size) } });
}
