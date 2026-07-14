import Link from "next/link";
import { prisma } from "@/lib/db";
import { assignTripResources, createTrip, updateTripStatus } from "@/lib/actions";
import { formatDate } from "@/lib/format";
import { TRIP_STATUSES, labelize } from "@/lib/constants";
import { StatusBadge } from "@/components/StatusBadge";

export const dynamic = "force-dynamic";

function toDateInput(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export default async function DispatchPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const { date } = await searchParams;
  const today = toDateInput(new Date());
  const selected = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : today;
  const dayStart = new Date(`${selected}T00:00:00.000Z`);
  const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);

  const [trips, departures, bookings, vehicles, drivers, guides, cities] =
    await Promise.all([
      prisma.trip.findMany({
        where: { date: { gte: dayStart, lt: dayEnd } },
        include: {
          booking: { include: { customer: true, tour: true } },
          fromCity: true,
          toCity: true,
          vehicle: true,
          driver: true,
          guide: true,
        },
        orderBy: [{ pickupTime: "asc" }, { id: "asc" }],
      }),
      prisma.booking.findMany({
        where: {
          startDate: { gte: dayStart, lt: dayEnd },
          status: { in: ["CONFIRMED", "PAID"] },
          trips: { none: {} },
        },
        include: { customer: true, tour: true },
        orderBy: { startDate: "asc" },
      }),
      prisma.booking.findMany({
        where: { status: { in: ["CONFIRMED", "PAID"] } },
        include: { customer: true, tour: true },
        orderBy: { startDate: "asc" },
      }),
      prisma.vehicle.findMany({ orderBy: { name: "asc" } }),
      prisma.driver.findMany({ orderBy: { name: "asc" } }),
      prisma.guide.findMany({ orderBy: { name: "asc" } }),
      prisma.city.findMany({ include: { country: true }, orderBy: { name: "asc" } }),
    ]);

  const active = trips.filter((t) => t.status !== "CANCELLED");
  const enRoute = trips.filter((t) => t.status === "EN_ROUTE").length;
  const unassigned = active.filter(
    (t) => !t.vehicleId || !t.driverId
  ).length;

  const prevDay = toDateInput(new Date(dayStart.getTime() - 24 * 60 * 60 * 1000));
  const nextDay = toDateInput(dayEnd);

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Dispatch</h1>
          <p className="subtitle">
            Trip board for {formatDate(dayStart)} — assign vehicles, drivers and
            guides
          </p>
        </div>
        <form className="inline" method="get" action="/dispatch">
          <Link href={`/dispatch?date=${prevDay}`} className="chip">
            ← Prev
          </Link>
          <Link href={`/dispatch?date=${today}`} className="chip">
            Today
          </Link>
          <Link href={`/dispatch?date=${nextDay}`} className="chip">
            Next →
          </Link>
          <label className="field">
            Date
            <input type="date" name="date" defaultValue={selected} />
          </label>
          <button type="submit" className="secondary">
            Go
          </button>
        </form>
      </div>

      <div className="stat-grid">
        <div className="stat">
          <div className="stat-label">Trips this day</div>
          <div className="stat-value">{active.length}</div>
        </div>
        <div className="stat">
          <div className="stat-label">En route</div>
          <div className="stat-value">{enRoute}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Missing vehicle/driver</div>
          <div className="stat-value">{unassigned}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Departures without a trip</div>
          <div className="stat-value">{departures.length}</div>
        </div>
      </div>

      {departures.length > 0 ? (
        <div className="card">
          <h2>Departures on {formatDate(dayStart)} not yet dispatched</h2>
          <table>
            <thead>
              <tr>
                <th>Ref</th>
                <th>Customer</th>
                <th>Tour / Transfer</th>
                <th>Pax</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {departures.map((b) => (
                <tr key={b.id}>
                  <td>
                    <Link href={`/bookings/${b.id}`}>{b.ref}</Link>
                  </td>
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
        </div>
      ) : null}

      <div className="card">
        <h2>New trip</h2>
        <form action={createTrip} className="grid">
          <label className="field">
            Date
            <input type="date" name="date" required defaultValue={selected} />
          </label>
          <label className="field">
            Pickup time
            <input type="time" name="pickupTime" />
          </label>
          <label className="field">
            Booking (optional)
            <select name="bookingId" defaultValue={0}>
              <option value={0}>— ad-hoc trip —</option>
              {bookings.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.ref} · {b.customer.name} · {b.tour.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Pax
            <input type="number" name="pax" min={1} defaultValue={1} />
          </label>
          <label className="field">
            From city
            <select name="fromCityId" defaultValue={0}>
              <option value={0}>— none —</option>
              {cities.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}, {c.country.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            To city
            <select name="toCityId" defaultValue={0}>
              <option value={0}>— none —</option>
              {cities.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}, {c.country.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Pickup location
            <input type="text" name="pickupLocation" placeholder="Hotel Grand, lobby" />
          </label>
          <label className="field">
            Drop-off location
            <input type="text" name="dropoffLocation" placeholder="Airport, terminal 1" />
          </label>
          <label className="field">
            Vehicle
            <select name="vehicleId" defaultValue={0}>
              <option value={0}>— unassigned —</option>
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} ({v.seats} seats, {labelize(v.status)})
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Driver
            <select name="driverId" defaultValue={0}>
              <option value={0}>— unassigned —</option>
              {drivers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({labelize(d.status)})
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Tour guide
            <select name="guideId" defaultValue={0}>
              <option value={0}>— unassigned —</option>
              {guides.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} ({labelize(g.status)})
                </option>
              ))}
            </select>
          </label>
          <label className="field field-full">
            Notes
            <input type="text" name="notes" placeholder="Flight TK322 arrives 14:20…" />
          </label>
          <div>
            <button type="submit">Create trip</button>
          </div>
        </form>
      </div>

      <div className="card">
        <h2>Trip board — {formatDate(dayStart)}</h2>
        {trips.length === 0 ? (
          <p className="empty">No trips scheduled for this day.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Time</th>
                <th>Trip</th>
                <th>Route</th>
                <th>Pax</th>
                <th>Assignment</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {trips.map((t) => (
                <tr key={t.id}>
                  <td>{t.pickupTime ?? "—"}</td>
                  <td>
                    {t.booking ? (
                      <>
                        <Link href={`/bookings/${t.booking.id}`}>
                          {t.booking.ref}
                        </Link>
                        <div style={{ color: "var(--muted)", fontSize: 13 }}>
                          {t.booking.customer.name} · {t.booking.tour.name}
                        </div>
                      </>
                    ) : (
                      <>
                        <strong>Ad-hoc</strong>
                        {t.notes ? (
                          <div style={{ color: "var(--muted)", fontSize: 13 }}>
                            {t.notes}
                          </div>
                        ) : null}
                      </>
                    )}
                  </td>
                  <td>
                    {t.fromCity || t.pickupLocation ? (
                      <>
                        {t.fromCity?.name ?? ""}
                        {t.pickupLocation ? (
                          <div style={{ color: "var(--muted)", fontSize: 13 }}>
                            {t.pickupLocation}
                          </div>
                        ) : null}
                      </>
                    ) : (
                      "—"
                    )}
                    {t.toCity || t.dropoffLocation ? (
                      <>
                        {" → "}
                        {t.toCity?.name ?? ""}
                        {t.dropoffLocation ? (
                          <div style={{ color: "var(--muted)", fontSize: 13 }}>
                            {t.dropoffLocation}
                          </div>
                        ) : null}
                      </>
                    ) : null}
                  </td>
                  <td>{t.pax}</td>
                  <td>
                    <form action={assignTripResources} className="grid" style={{ gap: 6 }}>
                      <input type="hidden" name="id" value={t.id} />
                      <select name="vehicleId" defaultValue={t.vehicleId ?? 0}>
                        <option value={0}>— vehicle —</option>
                        {vehicles.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.name}
                          </option>
                        ))}
                      </select>
                      <select name="driverId" defaultValue={t.driverId ?? 0}>
                        <option value={0}>— driver —</option>
                        {drivers.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                      <select name="guideId" defaultValue={t.guideId ?? 0}>
                        <option value={0}>— guide —</option>
                        {guides.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.name}
                          </option>
                        ))}
                      </select>
                      <div>
                        <button type="submit" className="secondary">
                          Assign
                        </button>
                      </div>
                    </form>
                  </td>
                  <td>
                    <StatusBadge value={t.status} />
                    <form action={updateTripStatus} className="grid" style={{ gap: 6, marginTop: 6 }}>
                      <input type="hidden" name="id" value={t.id} />
                      <select name="status" defaultValue={t.status}>
                        {TRIP_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {labelize(s)}
                          </option>
                        ))}
                      </select>
                      <div>
                        <button type="submit" className="secondary">
                          Update
                        </button>
                      </div>
                    </form>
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
