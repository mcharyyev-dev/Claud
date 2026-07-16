import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { formatDateTime, formatMoney } from "@/lib/format";
import { StatusBadge } from "@/components/StatusBadge";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requireUser();
  if (user.role === "SUPER_ADMIN") redirect("/admin");
  if (user.role === "DRIVER") redirect("/my-trips");
  if (user.role === "GUIDE") redirect("/my-tours");
  const companyId = user.companyId!;

  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(startOfDay.getTime() + 86_400_000);
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);

  const [todayTrips, unassigned, vehicles, monthRevenue, vatCollected, upcoming, openInvoices] =
    await Promise.all([
      prisma.trip.count({
        where: { companyId, plannedStart: { gte: startOfDay, lt: endOfDay }, status: { not: "CANCELLED" } },
      }),
      prisma.booking.count({ where: { companyId, status: "CONFIRMED" } }),
      prisma.vehicle.count({ where: { companyId, status: "ACTIVE" } }),
      prisma.booking.aggregate({
        where: { companyId, status: { in: ["DISPATCHED", "IN_PROGRESS", "COMPLETED"] }, startsAt: { gte: monthStart } },
        _sum: { priceNet: true },
      }),
      prisma.invoice.aggregate({
        where: { companyId, direction: "RECEIVABLE", status: { in: ["ISSUED", "PARTIALLY_PAID", "PAID"] }, issuedOn: { gte: monthStart } },
        _sum: { vatAmount: true },
      }),
      prisma.booking.findMany({
        where: { companyId, startsAt: { gte: startOfDay }, status: { in: ["CONFIRMED", "DISPATCHED"] } },
        include: { program: true, vehicleType: true, trips: { include: { driver: true, guide: true, vehicle: true } } },
        orderBy: { startsAt: "asc" },
        take: 8,
      }),
      prisma.invoice.count({ where: { companyId, status: { in: ["ISSUED", "PARTIALLY_PAID"] } } }),
    ]);

  return (
    <>
      <div className="page-header">
        <div>
          <h1>{user.companyName}</h1>
          <p className="subtitle">Business health at a glance</p>
        </div>
      </div>

      <div className="stat-grid">
        <div className="stat">
          <div className="stat-label">Trips today</div>
          <div className="stat-value">{todayTrips}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Awaiting dispatch</div>
          <div className="stat-value" style={unassigned > 0 ? { color: "var(--amber)" } : {}}>
            {unassigned}
          </div>
        </div>
        <div className="stat">
          <div className="stat-label">Active vehicles</div>
          <div className="stat-value">{vehicles}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Revenue this month (net)</div>
          <div className="stat-value">{formatMoney(monthRevenue._sum.priceNet ?? 0)}</div>
        </div>
        <div className="stat">
          <div className="stat-label">VAT collected this month</div>
          <div className="stat-value">{formatMoney(vatCollected._sum.vatAmount ?? 0)}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Open invoices</div>
          <div className="stat-value">{openInvoices}</div>
        </div>
      </div>

      <div className="card">
        <h2>Upcoming departures</h2>
        {upcoming.length === 0 ? (
          <p className="empty">Nothing scheduled.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Ref</th>
                <th>Program</th>
                <th>Start</th>
                <th>Pax</th>
                <th>Vehicle / Driver</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {upcoming.map((b) => {
                const trip = b.trips.find((t) => t.status !== "CANCELLED");
                return (
                  <tr key={b.id}>
                    <td>
                      <Link href={`/bookings/${b.id}`}>{b.ref}</Link>
                    </td>
                    <td>{b.program.name}</td>
                    <td>{formatDateTime(b.startsAt)}</td>
                    <td>{b.pax}</td>
                    <td>
                      {trip?.vehicle
                        ? `${trip.vehicle.name} · ${trip.driver?.fullName ?? "—"}`
                        : "Not assigned"}
                    </td>
                    <td>
                      <StatusBadge value={b.status} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
