import Link from "next/link";
import { prisma } from "@/lib/db";
import { formatDate, formatMoney } from "@/lib/format";
import { BOOKING_STATUSES, labelize } from "@/lib/constants";
import { StatusBadge } from "@/components/StatusBadge";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const now = new Date();
  const in7days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  const todayStart = new Date(now);
  todayStart.setUTCHours(0, 0, 0, 0);
  const todayEnd = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000);

  const [customerCount, upcoming, statusCounts, monthPayments, recentBookings, tripsToday] =
    await Promise.all([
      prisma.customer.count(),
      prisma.booking.findMany({
        where: {
          startDate: { gte: now, lte: in7days },
          status: { in: ["CONFIRMED", "PAID"] },
        },
        include: { customer: true, tour: true },
        orderBy: { startDate: "asc" },
      }),
      prisma.booking.groupBy({ by: ["status"], _count: { _all: true } }),
      prisma.payment.aggregate({
        where: { paidAt: { gte: monthStart } },
        _sum: { amount: true },
      }),
      prisma.booking.findMany({
        include: { customer: true, tour: true },
        orderBy: { createdAt: "desc" },
        take: 8,
      }),
      prisma.trip.count({
        where: {
          date: { gte: todayStart, lt: todayEnd },
          status: { not: "CANCELLED" },
        },
      }),
    ]);

  const countByStatus = Object.fromEntries(
    statusCounts.map((s) => [s.status, s._count._all])
  );
  const activeBookings =
    (countByStatus.CONFIRMED ?? 0) + (countByStatus.PAID ?? 0);

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Dashboard</h1>
          <p className="subtitle">Your operation at a glance</p>
        </div>
        <Link href="/bookings">
          <button>+ New booking</button>
        </Link>
      </div>

      <div className="stat-grid">
        <div className="stat">
          <div className="stat-label">
            <Link href="/dispatch">Trips today</Link>
          </div>
          <div className="stat-value">{tripsToday}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Departures next 7 days</div>
          <div className="stat-value">{upcoming.length}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Active bookings</div>
          <div className="stat-value">{activeBookings}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Revenue this month</div>
          <div className="stat-value">
            {formatMoney(monthPayments._sum.amount ?? 0)}
          </div>
        </div>
        <div className="stat">
          <div className="stat-label">Customers</div>
          <div className="stat-value">{customerCount}</div>
        </div>
      </div>

      <div className="card">
        <h2>Pipeline</h2>
        <div className="filters" style={{ marginBottom: 0 }}>
          {BOOKING_STATUSES.map((status) => (
            <Link
              key={status}
              href={`/bookings?status=${status}`}
              className="chip"
            >
              {labelize(status)}: <strong>{countByStatus[status] ?? 0}</strong>
            </Link>
          ))}
        </div>
      </div>

      <div className="card">
        <h2>Upcoming departures (7 days)</h2>
        {upcoming.length === 0 ? (
          <p className="empty">No confirmed departures in the next 7 days.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Ref</th>
                <th>Date</th>
                <th>Customer</th>
                <th>Tour / Transfer</th>
                <th>Pax</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {upcoming.map((b) => (
                <tr key={b.id}>
                  <td>
                    <Link href={`/bookings/${b.id}`}>{b.ref}</Link>
                  </td>
                  <td>{formatDate(b.startDate)}</td>
                  <td>{b.customer.name}</td>
                  <td>{b.tour.name}</td>
                  <td>{b.pax}</td>
                  <td>
                    <StatusBadge value={b.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="card">
        <h2>Recent bookings</h2>
        {recentBookings.length === 0 ? (
          <p className="empty">No bookings yet — create your first one.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Ref</th>
                <th>Customer</th>
                <th>Tour / Transfer</th>
                <th>Start</th>
                <th>Total</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {recentBookings.map((b) => (
                <tr key={b.id}>
                  <td>
                    <Link href={`/bookings/${b.id}`}>{b.ref}</Link>
                  </td>
                  <td>{b.customer.name}</td>
                  <td>{b.tour.name}</td>
                  <td>{formatDate(b.startDate)}</td>
                  <td>{formatMoney(b.totalPrice, b.currency)}</td>
                  <td>
                    <StatusBadge value={b.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
