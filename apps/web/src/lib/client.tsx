"use client";
import { createContext, useContext, useState } from "react";
import { QueryClient, QueryClientProvider, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ShellData } from "@/server/session";
import { toast } from "@/components/ui/toast";

export class ApiError extends Error {
  constructor(public code: string, message: string, public status: number, public details?: unknown) {
    super(message);
  }
}

export async function request<T = unknown>(url: string, method = "GET", body?: unknown): Promise<T> {
  const r = await fetch(url, {
    method,
    headers: body !== undefined ? { "content-type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    credentials: "same-origin",
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(j.error?.code ?? "INTERNAL", j.error?.message ?? "Error inesperado", r.status, j.error?.details);
  return j.data as T;
}

const ShellCtx = createContext<ShellData | null>(null);
export const useShell = () => {
  const v = useContext(ShellCtx);
  if (!v) throw new Error("useShell fuera del panel");
  return v;
};

export function Providers({ shell, children }: { shell: ShellData | null; children: React.ReactNode }) {
  const [qc] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 2000, refetchOnWindowFocus: true, retry: 1 } } }));
  return (
    <QueryClientProvider client={qc}>
      <ShellCtx.Provider value={shell}>{children}</ShellCtx.Provider>
    </QueryClientProvider>
  );
}

/** URL base de la API del tenant actual */
export function useApiBase() {
  const s = useShell();
  return `/api/v1/${s.org}/${s.branch}`;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function useApi<T = any>(path: string | null, opts: { live?: number; enabled?: boolean } = {}) {
  const base = useApiBase();
  return useQuery<T>({
    queryKey: [base, path],
    queryFn: () => request<T>(`${base}/${path}`),
    enabled: path !== null && opts.enabled !== false,
    refetchInterval: opts.live,
  });
}

/** Mutación que muestra errores en un toast e invalida las consultas del tenant */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function useAction<V = any, R = any>(fn: (vars: V, base: string) => [method: string, path: string, body?: unknown], opts: { success?: string; onSuccess?: (r: R) => void } = {}) {
  const base = useApiBase();
  const qc = useQueryClient();
  return useMutation<R, ApiError, V>({
    mutationFn: (vars) => {
      const [method, path, body] = fn(vars, base);
      return request<R>(`${base}/${path}`, method, body);
    },
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: [base] });
      if (opts.success) toast(opts.success, "success");
      opts.onSuccess?.(r);
    },
    onError: (e) => toast(e.message, "error"),
  });
}
