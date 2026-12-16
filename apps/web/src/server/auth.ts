import "server-only";
import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import type { EmailConfig } from "next-auth/providers/email";
import { DrizzleAdapter } from "@auth/drizzle-adapter";
import { and, eq, isNull } from "drizzle-orm";
import { accounts, memberships, sessions, users, verificationTokens } from "@fro/db";
import { platform } from "@fro/core";
import { db } from "./db";
import { loginEmail, sendMail } from "./mailer";

/** Enlace mágico. Se envía por SMTP (EMAIL_SERVER) o Resend; en desarrollo se imprime en la consola del servidor. */
const magicLink: EmailConfig = {
  id: "email",
  type: "email",
  name: "Correo",
  from: process.env.EMAIL_FROM ?? "no-reply@example.com",
  maxAge: 15 * 60,
  options: {},
  async sendVerificationRequest({ identifier, url }) {
    if (await sendMail(identifier, loginEmail(url))) return;
    if (process.env.NODE_ENV === "production" && process.env.EMAIL_DEV_CONSOLE !== "true")
      throw new Error("Configura EMAIL_SERVER (SMTP) o RESEND_API_KEY para enviar los enlaces de acceso");
    console.log(`\n[auth] Enlace de acceso para ${identifier}:\n${url}\n`);
  },
};

export const { handlers, auth, signIn, signOut } = NextAuth(async () => {
  const d = await db();
  return {
    adapter: DrizzleAdapter(d, { usersTable: users, accountsTable: accounts, sessionsTable: sessions, verificationTokensTable: verificationTokens } as never),
    session: { strategy: "database", maxAge: 30 * 24 * 3600 },
    trustHost: true,
    pages: { signIn: "/login", verifyRequest: "/login?enviado=1", error: "/login" },
    providers: [
      magicLink,
      ...(process.env.AUTH_GOOGLE_ID ? [Google({ allowDangerousEmailAccountLinking: true })] : []),
    ],
    callbacks: {
      async signIn({ user }) {
        // Vincula invitaciones pendientes con el usuario que entra
        if (user.email && user.id) {
          await d.update(memberships).set({ userId: user.id })
            .where(and(eq(memberships.invitedEmail, user.email.toLowerCase()), isNull(memberships.userId)));
          await platform.syncPlatformAdmin(d, user.id, user.email);
        }
        return true;
      },
      session({ session, user }) {
        session.user.id = user.id;
        return session;
      },
    },
    events: {
      async createUser({ user }) {
        if (user.email && user.id) {
          await d.update(memberships).set({ userId: user.id })
            .where(and(eq(memberships.invitedEmail, user.email.toLowerCase()), isNull(memberships.userId)));
          await platform.syncPlatformAdmin(d, user.id, user.email);
        }
      },
    },
  };
});
