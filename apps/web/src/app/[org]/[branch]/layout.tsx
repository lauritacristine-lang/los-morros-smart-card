import { Providers } from "@/lib/client";
import { pageTenant, shellData } from "@/server/session";
import Shell from "@/components/Shell";

export default async function PanelLayout({ children, params }: { children: React.ReactNode; params: Promise<{ org: string; branch: string }> }) {
  const { org, branch } = await params;
  const ctx = await pageTenant(org, branch);
  const shell = await shellData(ctx);
  const brand = shell.branding?.primaryColor;
  return (
    <div style={brand ? ({ "--brand-500": brand } as React.CSSProperties) : undefined}>
      <Providers shell={shell}>
        <Shell>{children}</Shell>
      </Providers>
    </div>
  );
}
