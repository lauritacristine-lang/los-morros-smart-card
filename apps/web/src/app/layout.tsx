import type { Metadata } from "next";
import "@fontsource-variable/plus-jakarta-sans";
import "@/styles/globals.css";
import { Toaster } from "@/components/ui/toast";

export const metadata: Metadata = { title: { default: "Restaurant OS", template: "%s · Restaurant OS" }, description: "Sistema operativo para restaurantes" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>
        {children}
        <Toaster />
      </body>
    </html>
  );
}
