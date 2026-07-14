import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "VoyageCRM",
  description: "CRM for the transport and tourism sector",
};

const NAV = [
  { href: "/", label: "Dashboard", icon: "◈" },
  { href: "/dispatch", label: "Dispatch", icon: "📡" },
  { href: "/bookings", label: "Bookings", icon: "🗓" },
  { href: "/customers", label: "Customers", icon: "👤" },
  { href: "/tours", label: "Tours & Transfers", icon: "🧭" },
  { href: "/fleet", label: "Fleet", icon: "🚌" },
  { href: "/team", label: "Drivers & Guides", icon: "🧑‍✈️" },
  { href: "/destinations", label: "Destinations", icon: "🌍" },
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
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
              {NAV.map((item) => (
                <Link key={item.href} href={item.href} className="nav-link">
                  <span className="nav-icon">{item.icon}</span>
                  {item.label}
                </Link>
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
