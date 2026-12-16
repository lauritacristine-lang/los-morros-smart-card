import Link from "next/link";
import { redirect } from "next/navigation";
import { accessibleBranches } from "@fro/core";
import { users } from "@fro/db";
import { eq } from "drizzle-orm";
import { db } from "@/server/db";
import { requireUser } from "@/server/session";
import { signOutAction } from "@/app/actions";
import CreateOrg from "./CreateOrg";

export const metadata = { title: "Elige tu restaurante" };

export default async function Select({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const userId = await requireUser();
  const d = await db();
  const branches = await accessibleBranches(d, userId);
  const [me] = await d.select({ admin: users.isPlatformAdmin }).from(users).where(eq(users.id, userId));
  const q = await searchParams;
  if (branches.length === 1 && !q.error && !me?.admin) redirect(`/${branches[0].orgSlug}/${branches[0].branchSlug}`);
  return (
    <main className="grid min-h-screen place-items-center p-4">
      <div className="card w-full max-w-md">
        <h1 className="h1 mb-1">{branches.length ? "Elige la sucursal" : "Crea tu restaurante"}</h1>
        {q.error && <p className="mb-3 rounded-xl bg-rose-50 px-3 py-2 text-sm text-danger">No tienes acceso a esa sucursal.</p>}
        {branches.length > 0 && (
          <ul className="mb-6 mt-4 space-y-2">
            {branches.map((b) => (
              <li key={`${b.orgSlug}/${b.branchSlug}`}>
                <Link href={`/${b.orgSlug}/${b.branchSlug}`} className="block rounded-2xl px-4 py-3 shadow-[0_0_0_1px_var(--border)] hover:bg-soft">
                  <b>{b.orgName}</b> <span className="text-muted">· {b.branchName}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {me?.admin && <Link href="/admin" className="btn btn-secondary mb-3 w-full">Panel de plataforma</Link>}
        <CreateOrg first={!branches.length && !me?.admin} />
        <form action={signOutAction} className="mt-4 text-center"><button className="text-sm text-muted hover:text-ink">Cerrar sesión</button></form>
      </div>
    </main>
  );
}
