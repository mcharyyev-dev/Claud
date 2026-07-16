import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import { getSession, Role } from "@/lib/auth";
import { logout } from "@/lib/actions";
import { StatusBadge } from "@/components/StatusBadge";

export const metadata: Metadata = {
  title: "VoyageCRM",
  description: "Multi-tenant transport & tourism CRM and dispatch for the UAE",
};

type NavItem = { href: string; label: string; icon: string };

function navFor(role: Role): NavItem[] {
  switch (role) {
    case "SUPER_ADMIN":
      return [
        { href: "/admin", label: "Companies", icon: "🏢" },
        { href: "/bookings", label: "All Bookings", icon: "🗓" },
        { href: "/reports", label: "Global Reports", icon: "📊" },
      ];
    case "ADMIN":
      return [
        { href: "/", label: "Dashboard", icon: "◈" },
        { href: "/bookings", label: "Bookings", icon: "🗓" },
        { href: "/dispatch", label: "Dispatch", icon: "🚦" },
        { href: "/fleet", label: "Fleet", icon: "🚌" },
        { href: "/programs", label: "Programs", icon: "🧭" },
        { href: "/contracts", label: "Contracts", icon: "📄" },
        { href: "/staff", label: "Staff", icon: "👥" },
        { href: "/finance", label: "Finance", icon: "💰" },
        { href: "/reports", label: "Reports", icon: "📊" },
      ];
    case "OPERATION":
      return [
        { href: "/", label: "Dashboard", icon: "◈" },
        { href: "/bookings", label: "Bookings", icon: "🗓" },
        { href: "/dispatch", label: "Dispatch", icon: "🚦" },
        { href: "/fleet", label: "Fleet", icon: "🚌" },
        { href: "/programs", label: "Programs", icon: "🧭" },
      ];
    case "ACCOUNTANT":
      return [
        { href: "/", label: "Dashboard", icon: "◈" },
        { href: "/contracts", label: "Contracts", icon: "📄" },
        { href: "/finance", label: "Finance", icon: "💰" },
        { href: "/reports", label: "Reports", icon: "📊" },
      ];
    case "DRIVER":
      return [{ href: "/my-trips", label: "My Trips", icon: "🚗" }];
    case "GUIDE":
      return [{ href: "/my-tours", label: "My Tours", icon: "🧭" }];
  }
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getSession();

  if (!user) {
    return (
      <html lang="en">
        <body>{children}</body>
      </html>
    );
  }

  return (
    <html lang="en">
      <body>
        <div className="shell">
          <aside className="sidebar">
            <div className="brand">
              <span className="brand-mark">V</span>
              <span>VoyageCRM</span>
            </div>
            <nav>
              {navFor(user.role).map((item) => (
                <Link key={item.href} href={item.href} className="nav-link">
                  <span className="nav-icon">{item.icon}</span>
                  {item.label}
                </Link>
              ))}
            </nav>
            <div className="sidebar-footer">
              <div style={{ marginBottom: 8 }}>
                <div style={{ color: "#fff", fontWeight: 600 }}>{user.fullName}</div>
                <div>{user.companyName ?? "Platform"}</div>
                <div style={{ marginTop: 4 }}>
                  <StatusBadge value={user.role} />
                </div>
              </div>
              <form action={logout}>
                <button className="secondary" style={{ padding: "5px 12px", fontSize: 12 }}>
                  Sign out
                </button>
              </form>
            </div>
          </aside>
          <main className="content">{children}</main>
        </div>
      </body>
    </html>
  );
}
