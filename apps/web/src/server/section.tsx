import "server-only";
import { requireSection } from "./session";

/** Página protegida por sección: valida tenant, módulo y permiso en el servidor antes de renderizar la vista. */
export function section(key: string, View: React.ComponentType) {
  return async function Page({ params }: { params: Promise<{ org: string; branch: string }> }) {
    const { org, branch } = await params;
    await requireSection(org, branch, key);
    return <View />;
  };
}
