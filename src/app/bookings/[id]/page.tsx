import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import {
  addCommunication,
  addPayment,
  assignBookingResources,
  updateBookingStatus,
} from "@/lib/actions";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import {
  BOOKING_STATUSES,
  COMM_CHANNELS,
  PAYMENT_METHODS,
  labelize,
} from "@/lib/constants";
import { StatusBadge } from "@/components/StatusBadge";

export const dynamic = "force-dynamic";

export default async function BookingDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const bookingId = Number(id);
  if (!Number.isInteger(bookingId)) notFound();

  const [booking, vehicles, drivers, guides] = await Promise.all([
    prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        customer: true,
        tour: true,
        vehicle: true,
        driver: true,
        guide: true,
        payments: { orderBy: { paidAt: "desc" } },
        communications: { orderBy: { at: "desc" } },
      },
    }),
    prisma.vehicle.findMany({ orderBy: { name: "asc" } }),
    prisma.driver.findMany({ orderBy: { name: "asc" } }),
    prisma.guide.findMany({ orderBy: { name: "asc" } }),
  ]);

  if (!booking) notFound();

  const paid = booking.payments.reduce((sum, p) => sum + p.amount, 0);
  const balance = booking.totalPrice - paid;

  return (
    <>
      <div className="page-header">
        <div>
          <h1>
            {booking.ref} <StatusBadge value={booking.status} />
          </h1>
          <p className="subtitle">
            <Link href={`/customers/${booking.customerId}`}>
              {booking.customer.name}
            </Link>{" "}
            · {booking.tour.name}
          </p>
        </div>
        <form action={updateBookingStatus} className="inline">
          <input type="hidden" name="id" value={booking.id} />
          <label className="field">
            Change status
            <select name="status" defaultValue={booking.status}>
              {BOOKING_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {labelize(s)}
                </option>
              ))}
            </select>
          </label>
          <button type="submit">Update</button>
        </form>
      </div>

      <div className="two-col">
        <div className="card">
          <h2>Details</h2>
          <dl className="meta-list">
            <div>
              <dt>Dates</dt>
              <dd>
                {formatDate(booking.startDate)}
                {booking.endDate ? ` → ${formatDate(booking.endDate)}` : ""}
              </dd>
            </div>
            <div>
              <dt>Passengers</dt>
              <dd>{booking.pax}</dd>
            </div>
            <div>
              <dt>Total price</dt>
              <dd>{formatMoney(booking.totalPrice, booking.currency)}</dd>
            </div>
            <div>
              <dt>Paid</dt>
              <dd>{formatMoney(paid, booking.currency)}</dd>
            </div>
            <div>
              <dt>Balance due</dt>
              <dd style={{ color: balance > 0 ? "var(--red)" : "var(--green)" }}>
                {formatMoney(balance, booking.currency)}
              </dd>
            </div>
            {booking.notes ? (
              <div>
                <dt>Notes</dt>
                <dd>{booking.notes}</dd>
              </div>
            ) : null}
          </dl>
        </div>

        <div className="card">
          <h2>Vehicle, driver &amp; guide</h2>
          <dl className="meta-list" style={{ marginBottom: 14 }}>
            <div>
              <dt>Vehicle</dt>
              <dd>{booking.vehicle ? booking.vehicle.name : "Not assigned"}</dd>
            </div>
            <div>
              <dt>Driver</dt>
              <dd>{booking.driver ? booking.driver.name : "Not assigned"}</dd>
            </div>
            <div>
              <dt>Tour guide</dt>
              <dd>{booking.guide ? booking.guide.name : "Not assigned"}</dd>
            </div>
          </dl>
          <form action={assignBookingResources} className="grid">
            <input type="hidden" name="id" value={booking.id} />
            <label className="field">
              Vehicle
              <select name="vehicleId" defaultValue={booking.vehicleId ?? 0}>
                <option value={0}>— none —</option>
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({v.seats} seats)
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Driver
              <select name="driverId" defaultValue={booking.driverId ?? 0}>
                <option value={0}>— none —</option>
                {drivers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Tour guide
              <select name="guideId" defaultValue={booking.guideId ?? 0}>
                <option value={0}>— none —</option>
                {guides.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                    {g.languages ? ` (${g.languages})` : ""}
                  </option>
                ))}
              </select>
            </label>
            <div>
              <button type="submit" className="secondary">
                Assign
              </button>
            </div>
          </form>
        </div>
      </div>

      <div className="two-col">
        <div className="card">
          <h2>Payments</h2>
          {booking.payments.length === 0 ? (
            <p className="empty">No payments recorded.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Amount</th>
                  <th>Method</th>
                  <th>Note</th>
                </tr>
              </thead>
              <tbody>
                {booking.payments.map((p) => (
                  <tr key={p.id}>
                    <td>{formatDate(p.paidAt)}</td>
                    <td>{formatMoney(p.amount, booking.currency)}</td>
                    <td>{labelize(p.method)}</td>
                    <td>{p.note ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <form action={addPayment} className="inline" style={{ marginTop: 14 }}>
            <input type="hidden" name="bookingId" value={booking.id} />
            <label className="field">
              Amount
              <input type="number" name="amount" min={0.01} step="0.01" required />
            </label>
            <label className="field">
              Method
              <select name="method">
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {labelize(m)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Note
              <input type="text" name="note" placeholder="Deposit…" />
            </label>
            <button type="submit">Record payment</button>
          </form>
        </div>

        <div className="card">
          <h2>Communication log</h2>
          {booking.communications.length === 0 ? (
            <p className="empty">No communication recorded for this booking.</p>
          ) : (
            <ul className="timeline">
              {booking.communications.map((c) => (
                <li key={c.id}>
                  <div className="when">
                    {formatDateTime(c.at)} · {labelize(c.channel)} ·{" "}
                    {labelize(c.direction)}
                  </div>
                  {c.summary}
                </li>
              ))}
            </ul>
          )}
          <form action={addCommunication} className="grid" style={{ marginTop: 14 }}>
            <input type="hidden" name="customerId" value={booking.customerId} />
            <input type="hidden" name="bookingId" value={booking.id} />
            <label className="field">
              Channel
              <select name="channel">
                {COMM_CHANNELS.map((c) => (
                  <option key={c} value={c}>
                    {labelize(c)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Direction
              <select name="direction">
                <option value="OUTBOUND">Outbound</option>
                <option value="INBOUND">Inbound</option>
              </select>
            </label>
            <label className="field field-full">
              Summary
              <input type="text" name="summary" required placeholder="Called about pickup time…" />
            </label>
            <div>
              <button type="submit" className="secondary">
                Log communication
              </button>
            </div>
          </form>
        </div>
      </div>
    </>
  );
}
