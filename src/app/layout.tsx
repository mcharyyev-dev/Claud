import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import { prisma } from "@/lib/db";
import { currentTenantId, setTenant } from "@/lib/actions";
import { MODULES, NAV_GROUPS } from "@/lib/modules";

export const metadata: Metadata = {
  title: "Transport & Tourism CRM",
  description: "Multi-tenant CRM & operations platform for transport and tourism companies",
};

export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const tenantId = await currentTenantId();
  const companies = await prisma.company.findMany({ where: { deletedAt: null }, orderBy: { id: "asc" } });

  return (
    <html lang="en">
      <body>
        <div className="shell">
          <aside className="sidebar">
            <div className="brand">
              <span className="brand-mark">T</span>
              <span>T&amp;T CRM</span>
            </div>
            <form action={setTenant} className="tenant-switch">
              <select name="tenantId" defaultValue={tenantId}>
                {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <button type="submit">Switch</button>
            </form>
            <nav className="nav-scroll">
              <Link href="/" className="nav-link"><span className="nav-icon">◈</span>Dashboard</Link>
              <Link href="/dispatch" className="nav-link"><span className="nav-icon">🚦</span>Dispatch</Link>
              {NAV_GROUPS.map((group) => (
                <div key={group}>
                  <div className="nav-group">{group}</div>
                  {MODULES.filter((m) => m.group === group).map((m) => (
                    <Link key={m.key} href={`/m/${m.key}`} className="nav-link">{m.label}</Link>
                  ))}
                </div>
              ))}
            </nav>
            <div className="sidebar-footer">Transport &amp; Tourism CRM</div>
          </aside>
          <main className="content">{children}</main>
        </div>
      </body>
    </html>
  );
}
