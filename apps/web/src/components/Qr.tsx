"use client";
import { useEffect, useState } from "react";
import QRCode from "qrcode";

export const qrDataUrl = (text: string, width = 480) => QRCode.toDataURL(text, { margin: 1, width, errorCorrectionLevel: "M" });

export function Qr({ value, className, size = 240 }: { value: string; className?: string; size?: number }) {
  const [src, setSrc] = useState("");
  useEffect(() => { if (value) qrDataUrl(value, size).then(setSrc); }, [value, size]);
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} alt="Código QR" className={className} /> : <div className={className} />;
}
