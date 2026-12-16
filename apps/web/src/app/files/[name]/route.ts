import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { uploadDir } from "@/server/storage";

const MIME: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

export async function GET(_: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  const m = /^[a-f0-9-]{8}-[a-f0-9]{24}\.(jpg|png|webp)$/.exec(name);
  if (!m) return new NextResponse("not found", { status: 404 });
  try {
    const buf = await fs.readFile(path.join(uploadDir(), name));
    return new NextResponse(new Uint8Array(buf), { headers: { "content-type": MIME[m[1]], "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" } });
  } catch {
    return new NextResponse("not found", { status: 404 });
  }
}
