import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Voyage Tours & Transfers",
  description:
    "Tours, airport transfers, and charters — plus the VoyageCRM dispatch system behind them.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
