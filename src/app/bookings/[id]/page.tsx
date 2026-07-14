import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import {
  addCommunication,
  addPayment,
  assignBookingResources,
  createTrip,
  updateBookingStatus,
} from "@/lib/actions";
import { formatDate, formatDateTime, formatMoney, formatTime } from "@/lib/format";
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

  const [booking, vehicles, drivers] = await Promise.all([
    prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        customer: true,
        tour: true,
        vehicle: true,
        driver: true,
        payments: { orderBy: { paidAt: "desc" } },
        communications: { orderBy: { at: "desc" } },
        trips: {
          include: { vehicle: true, driver: true },
          orderBy: { scheduledAt: "asc" },
        },
      },
    }),
    prisma.vehicle.findMany({ orderBy: { name: "asc" } }),
    prisma.driver.findMany({ orderBy: { name: "asc" } }),
  ]);

  if (!booking) notFound();

  const paid = booking.payments.reduce((sum, p) => sum + p.amount, 0);
  const balance = booking.totalPrice - paid;

  const start = booking.startDate;
  const pad = (n: number) => String(n).padStart(2, "0");
  const tripDefaultStart = `${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(
    start.getDate()
  )}T09:00`;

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
          <h2>Vehicle &amp; driver</h2>
          <dl className="meta-list" style={{ marginBottom: 14 }}>
            <div>
              <dt>Vehicle</dt>
              <dd>{booking.vehicle ? booking.vehicle.name : "Not assigned"}</dd>
            </div>
            <div>
              <dt>Driver</dt>
              <dd>{booking.driver ? booking.driver.name : "Not assigned"}</dd>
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
            <div>
              <button type="submit" className="secondary">
                Assign
              </button>
            </div>
          </form>
        </div>
      </div>

      <div className="card">
        <h2>Dispatch trips</h2>
        {booking.trips.length === 0 ? (
          <p className="empty">No trips scheduled for this booking yet.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Ref</th>
                <th>When</th>
                <th>Trip</th>
                <th>Route</th>
                <th>Vehicle / Driver</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {booking.trips.map((t) => (
                <tr key={t.id}>
                  <td>{t.ref}</td>
                  <td>
                    {formatDate(t.scheduledAt)} {formatTime(t.scheduledAt)}
                  </td>
                  <td>{t.title}</td>
                  <td>
                    {t.pickup}
                    {t.dropoff ? ` → ${t.dropoff}` : ""}
                  </td>
                  <td>
                    {t.vehicle?.name ?? "—"} / {t.driver?.name ?? "—"}
                  </td>
                  <td>
                    <StatusBadge value={t.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <form action={createTrip} className="grid" style={{ marginTop: 14 }}>
          <input type="hidden" name="bookingId" value={booking.id} />
          <input type="hidden" name="redirectTo" value={`/bookings/${booking.id}`} />
          <label className="field">
            Title
            <input
              type="text"
              name="title"
              required
              defaultValue={`${booking.tour.name} — ${booking.customer.name}`}
            />
          </label>
          <label className="field">
            Pickup
            <input type="text" name="pickup" required placeholder="Hotel lobby…" />
          </label>
          <label className="field">
            Drop-off
            <input type="text" name="dropoff" placeholder="Optional" />
          </label>
          <label className="field">
            Starts
            <input type="datetime-local" name="scheduledAt" required defaultValue={tripDefaultStart} />
          </label>
          <label className="field">
            Passengers
            <input type="number" name="pax" min={1} defaultValue={booking.pax} />
          </label>
          <div>
            <button type="submit" className="secondary">
              Schedule trip
            </button>
          </div>
        </form>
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
