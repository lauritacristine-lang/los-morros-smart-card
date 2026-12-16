import { redirect } from "next/navigation";
import { currentUserId } from "@/server/session";
import { emailSignIn, googleSignIn } from "@/app/actions";

export const metadata = { title: "Entrar" };

export default async function Login({ searchParams }: { searchParams: Promise<{ enviado?: string; error?: string }> }) {
  if (await currentUserId()) redirect("/select");
  const q = await searchParams;
  const google = !!process.env.AUTH_GOOGLE_ID;
  return (
    <main className="grid min-h-screen place-items-center p-4">
      <div className="card w-full max-w-sm">
        <div className="mb-6 grid size-12 place-items-center rounded-2xl bg-brand text-lg font-bold text-white">{(process.env.PLATFORM_NAME ?? "Restaurant OS").slice(0, 1)}</div>
        <p className="text-sm font-medium text-muted">{process.env.PLATFORM_NAME ?? "Restaurant OS"}</p>
        <h1 className="h1">Entra a la plataforma</h1>
        {q.enviado ? (
          <p className="sub mt-2">Te enviamos un enlace de acceso a tu correo. Ábrelo en este dispositivo. Vence en 15 minutos.</p>
        ) : (
          <>
            <p className="sub mb-6 mt-1">Sin contraseña: te mandamos un enlace a tu correo.</p>
            {q.error && <p className="mb-4 rounded-xl bg-rose-50 px-3 py-2 text-sm text-danger">No pudimos iniciar sesión. Pide un enlace nuevo.</p>}
            <form action={emailSignIn} className="space-y-3">
              <label className="block"><span className="label">Correo</span><input name="email" type="email" required autoComplete="email" className="input" placeholder="tu@correo.com" /></label>
              <button className="btn btn-primary w-full">Enviarme el enlace</button>
            </form>
            {google && (
              <form action={googleSignIn} className="mt-3"><button className="btn btn-ghost w-full">Continuar con Google</button></form>
            )}
          </>
        )}
      </div>
    </main>
  );
}
