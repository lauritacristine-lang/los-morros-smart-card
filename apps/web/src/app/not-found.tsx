import Link from "next/link";
export default function NotFound() {
  return <main className="grid min-h-screen place-items-center p-6 text-center"><div><p className="h1 mb-2">Página no encontrada</p><Link href="/select" className="btn btn-primary">Ir al panel</Link></div></main>;
}
