"use server";
import { redirect } from "next/navigation";
import { signIn, signOut } from "@/server/auth";

export async function signOutAction() {
  await signOut({ redirectTo: "/login" });
}

export async function emailSignIn(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Correo inválido");
  await signIn("email", { email, redirectTo: "/select", redirect: false });
  redirect("/login?enviado=1");
}

export async function googleSignIn() {
  await signIn("google", { redirectTo: "/select" });
}
