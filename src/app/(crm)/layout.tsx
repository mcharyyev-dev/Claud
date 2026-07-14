import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "VoyageCRM",
  description: "CRM and dispatch for the transport and tourism sector",
};

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: "◈" },
  { href: "/dispatch", label: "Dispatch", icon: "📡" },
  { href: "/bookings", label: "Bookings", icon: "🗓" },
  { href: "/customers", label: "Customers", icon: "👤" },
  { href: "/tours", label: "Tours & Transfers", icon: "🧭" },
  { href: "/fleet", label: "Fleet & Drivers", icon: "🚌" },
];

export default function CrmLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">V</span>
          <span>VoyageCRM</span>
        </div>
        <nav>
          {NAV.map((item) => (
            <Link key={item.href} href={item.href} className="nav-link">
              <span className="nav-icon">{item.icon}</span>
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="sidebar-footer">
          <Link href="/" className="nav-link" style={{ padding: 0 }}>
            🌐 View public website
          </Link>
          <div style={{ marginTop: 8 }}>Transport &amp; Tourism CRM</div>
        </div>
      </aside>
      <main className="content">{children}</main>
    </div>
  );
}
