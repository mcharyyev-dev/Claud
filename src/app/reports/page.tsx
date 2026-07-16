import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser, tenantWhere } from "@/lib/auth";
import { formatMoney } from "@/lib/format";

export const dynamic = "force-dynamic";

const DAY = 86_400_000;
const WINDOW_DAYS = 30;

// Report generator: financials (revenue, VAT), fleet utilization %,
// driver performance, and popular programs — last 30 days.
export default async function ReportsPage() {
  const user = await requireUser();
  if (!["ADMIN", "ACCOUNTANT", "SUPER_ADMIN"].includes(user.role)) redirect("/");

  const since = new Date(Date.now() - WINDOW_DAYS * DAY);
  const tenant = tenantWhere(user);

  const [bookings, trips, vehicles, invoices] = await Promise.all([
    prisma.booking.findMany({
      where: { ...tenant, startsAt: { gte: since }, status: { in: ["DISPATCHED", "IN_PROGRESS", "COMPLETED"] } },
      include: { program: true },
    }),
    prisma.trip.findMany({
      where: { ...tenant, plannedStart: { gte: since }, status: { not: "CANCELLED" } },
      include: { driver: { include: { driverProfile: true } }, vehicle: true },
    }),
    prisma.vehicle.findMany({ where: { ...tenant, status: { not: "RETIRED" } } }),
    prisma.invoice.findMany({
      where: { ...tenant, issuedOn: { gte: since }, status: { in: ["ISSUED", "PARTIALLY_PAID", "PAID"] } },
    }),
  ]);

  // Financials
  const revenueNet = bookings.reduce((s, b) => s + b.priceNet, 0);
  const vatOnBookings = bookings.reduce((s, b) => s + (b.priceNet * b.vatRate) / 100, 0);
  const vatCollected = invoices
    .filter((i) => i.direction === "RECEIVABLE")
    .reduce((s, i) => s + i.vatAmount, 0);
  const supplierCost = invoices
    .filter((i) => i.direction === "PAYABLE")
    .reduce((s, i) => s + i.subtotalNet, 0);

  // Fleet utilization: booked hours vs a 12 h/day baseline over the window
  const hoursByVehicle = new Map<string, number>();
  for (const t of trips) {
    if (!t.vehicleId) continue;
    const hours = (t.plannedEnd.getTime() - t.plannedStart.getTime()) / 3_600_000;
    hoursByVehicle.set(t.vehicleId, (hoursByVehicle.get(t.vehicleId) ?? 0) + hours);
  }
  const baseline = WINDOW_DAYS * 12;

  // Driver performance
  const byDriver = new Map<string, { name: string; rating: number; total: number; completed: number; late: number }>();
  for (const t of trips) {
    if (!t.driver) continue;
    const entry = byDriver.get(t.driver.id) ?? {
      name: t.driver.fullName,
      rating: t.driver.driverProfile?.rating ?? 5,
      total: 0,
      completed: 0,
      late: 0,
    };
    entry.total += 1;
    if (t.status === "COMPLETED") entry.completed += 1;
    if (t.actualStart && t.actualStart.getTime() > t.plannedStart.getTime() + 10 * 60_000) entry.late += 1;
    byDriver.set(t.driver.id, entry);
  }

  // Popular programs
  const byProgram = new Map<string, { name: string; count: number; pax: number; revenue: number }>();
  for (const b of bookings) {
    const entry = byProgram.get(b.programId) ?? { name: b.program.name, count: 0, pax: 0, revenue: 0 };
    entry.count += 1;
    entry.pax += b.pax;
    entry.revenue += b.priceNet;
    byProgram.set(b.programId, entry);
  }
  const popular = [...byProgram.values()].sort((a, b) => b.count - a.count);

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Reports — last {WINDOW_DAYS} days</h1>
          <p className="subtitle">
            {user.role === "SUPER_ADMIN" ? "Global (all companies)" : user.companyName}
          </p>
        </div>
      </div>

      <div className="stat-grid">
        <div className="stat">
          <div className="stat-label">Revenue (net)</div>
          <div className="stat-value">{formatMoney(revenueNet)}</div>
        </div>
        <div className="stat">
          <div className="stat-label">VAT on bookings</div>
          <div className="stat-value">{formatMoney(vatOnBookings)}</div>
        </div>
        <div className="stat">
          <div className="stat-label">VAT invoiced</div>
          <div className="stat-value">{formatMoney(vatCollected)}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Supplier cost (net)</div>
          <div className="stat-value">{formatMoney(supplierCost)}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Gross margin est.</div>
          <div className="stat-value">{formatMoney(revenueNet - supplierCost)}</div>
        </div>
      </div>

      <div className="two-col">
        <div className="card">
          <h2>Fleet utilization</h2>
          <table>
            <thead>
              <tr>
                <th>Vehicle</th>
                <th>Booked hours</th>
                <th>Utilization</th>
              </tr>
            </thead>
            <tbody>
              {vehicles.map((v) => {
                const hours = hoursByVehicle.get(v.id) ?? 0;
                const pct = Math.min(100, (hours / baseline) * 100);
                return (
                  <tr key={v.id}>
                    <td>{v.name}</td>
                    <td>{hours.toFixed(1)} h</td>
                    <td>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <div style={{ flex: 1, height: 8, background: "var(--slate-soft)", borderRadius: 4 }}>
                          <div
                            style={{
                              width: `${pct}%`,
                              height: "100%",
                              borderRadius: 4,
                              background: pct > 60 ? "var(--green)" : pct > 25 ? "var(--amber)" : "var(--red)",
                            }}
                          />
                        </div>
                        <span style={{ minWidth: 44, textAlign: "right" }}>{pct.toFixed(1)}%</span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="card">
          <h2>Driver performance</h2>
          <table>
            <thead>
              <tr>
                <th>Driver</th>
                <th>Trips</th>
                <th>Completed</th>
                <th>Late starts</th>
                <th>Rating</th>
              </tr>
            </thead>
            <tbody>
              {[...byDriver.values()]
                .sort((a, b) => b.completed - a.completed)
                .map((d) => (
                  <tr key={d.name}>
                    <td>{d.name}</td>
                    <td>{d.total}</td>
                    <td>{d.completed}</td>
                    <td>{d.late}</td>
                    <td>★ {d.rating.toFixed(1)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <h2>Popular programs</h2>
        <table>
          <thead>
            <tr>
              <th>Program</th>
              <th>Bookings</th>
              <th>Passengers</th>
              <th>Revenue (net)</th>
            </tr>
          </thead>
          <tbody>
            {popular.map((p) => (
              <tr key={p.name}>
                <td>{p.name}</td>
                <td>{p.count}</td>
                <td>{p.pax}</td>
                <td>{formatMoney(p.revenue)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
