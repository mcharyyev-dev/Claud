import Link from "next/link";
import { prisma } from "@/lib/db";
import { createBooking } from "@/lib/actions";
import { formatDate, formatMoney } from "@/lib/format";
import { BOOKING_STATUSES, labelize } from "@/lib/constants";
import { StatusBadge } from "@/components/StatusBadge";

export const dynamic = "force-dynamic";

export default async function BookingsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status } = await searchParams;
  const filter =
    status && (BOOKING_STATUSES as readonly string[]).includes(status)
      ? status
      : undefined;

  const [bookings, customers, tours] = await Promise.all([
    prisma.booking.findMany({
      where: filter ? { status: filter } : undefined,
      include: { customer: true, tour: true },
      orderBy: { startDate: "desc" },
    }),
    prisma.customer.findMany({ orderBy: { name: "asc" } }),
    prisma.tour.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
  ]);

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Bookings</h1>
          <p className="subtitle">
            {filter ? `Filtered by ${labelize(filter)}` : "All bookings"}
          </p>
        </div>
      </div>

      <div className="filters">
        <Link href="/bookings" className={`chip ${!filter ? "active" : ""}`}>
          All
        </Link>
        {BOOKING_STATUSES.map((s) => (
          <Link
            key={s}
            href={`/bookings?status=${s}`}
            className={`chip ${filter === s ? "active" : ""}`}
          >
            {labelize(s)}
          </Link>
        ))}
      </div>

      <div className="card">
        <h2>New booking</h2>
        {customers.length === 0 || tours.length === 0 ? (
          <p className="empty">
            Add at least one <Link href="/customers">customer</Link> and one{" "}
            <Link href="/tours">tour</Link> first.
          </p>
        ) : (
          <form action={createBooking} className="grid">
            <label className="field">
              Customer
              <select name="customerId" required>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Tour / Transfer
              <select name="tourId" required>
                {tours.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Start date
              <input type="date" name="startDate" required />
            </label>
            <label className="field">
              End date
              <input type="date" name="endDate" />
            </label>
            <label className="field">
              Passengers
              <input type="number" name="pax" min={1} defaultValue={1} required />
            </label>
            <label className="field">
              Total price (USD)
              <input type="number" name="totalPrice" min={0} step="0.01" defaultValue={0} />
            </label>
            <label className="field">
              Status
              <select name="status" defaultValue="INQUIRY">
                {BOOKING_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {labelize(s)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field field-full">
              Notes
              <input type="text" name="notes" placeholder="Pickup point, special requests…" />
            </label>
            <div>
              <button type="submit">Create booking</button>
            </div>
          </form>
        )}
      </div>

      <div className="card">
        {bookings.length === 0 ? (
          <p className="empty">No bookings found.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Ref</th>
                <th>Customer</th>
                <th>Tour / Transfer</th>
                <th>Dates</th>
                <th>Pax</th>
                <th>Total</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {bookings.map((b) => (
                <tr key={b.id}>
                  <td>
                    <Link href={`/bookings/${b.id}`}>{b.ref}</Link>
                  </td>
                  <td>
                    <Link href={`/customers/${b.customerId}`}>{b.customer.name}</Link>
                  </td>
                  <td>{b.tour.name}</td>
                  <td>
                    {formatDate(b.startDate)}
                    {b.endDate ? ` → ${formatDate(b.endDate)}` : ""}
                  </td>
                  <td>{b.pax}</td>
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
