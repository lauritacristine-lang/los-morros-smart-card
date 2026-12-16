import { redirect } from "next/navigation";
import { AppError, platform } from "@fro/core";
import { db } from "@/server/db";
import { requireUser } from "@/server/session";
import { Providers } from "@/lib/client";
import AdminView from "./AdminView";

export const metadata = { title: "Plataforma" };

export default async function AdminPage() {
  const userId = await requireUser();
  try {
    await platform.requirePlatformAdmin(await db(), userId);
  } catch (e) {
    if (e instanceof AppError) redirect("/select");
    throw e;
  }
  return <Providers shell={null}><AdminView platformName={process.env.PLATFORM_NAME ?? "Restaurant OS"} /></Providers>;
}
