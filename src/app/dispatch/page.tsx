import Link from "next/link";
import { prisma } from "@/lib/db";
import { assignTrip, createTrip, updateTripStatus } from "@/lib/actions";
import { formatTime } from "@/lib/format";
import { ACTIVE_TRIP_STATUSES, labelize } from "@/lib/constants";
import { StatusBadge } from "@/components/StatusBadge";

export const dynamic = "force-dynamic";

function toDateParam(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function parseDateParam(value: string | undefined): Date {
  if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split("-").map(Number);
    const parsed = new Date(y, m - 1, d);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  const today = new Date();
  return new Date(today.getFullYear(), today.getMonth(), today.getDate());
}

const NEXT_ACTIONS: Record<string, { status: string; label: string }[]> = {
  ASSIGNED: [{ status: "DISPATCHED", label: "Dispatch" }],
  DISPATCHED: [
    { status: "EN_ROUTE", label: "En route" },
    { status: "COMPLETED", label: "Complete" },
  ],
  EN_ROUTE: [{ status: "COMPLETED", label: "Complete" }],
};

export default async function DispatchPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; error?: string }>;
}) {
  const params = await searchParams;
  const day = parseDateParam(params.date);
  const dayEnd = new Date(day.getTime() + 24 * 60 * 60 * 1000);
  const dateParam = toDateParam(day);
  const prevParam = toDateParam(new Date(day.getTime() - 24 * 60 * 60 * 1000));
  const nextParam = toDateParam(dayEnd);
  const todayParam = toDateParam(new Date());

  const [trips, vehicles, drivers, linkableBookings] = await Promise.all([
    prisma.trip.findMany({
      where: { scheduledAt: { gte: day, lt: dayEnd } },
      include: { booking: { include: { customer: true } }, vehicle: true, driver: true },
      orderBy: { scheduledAt: "asc" },
    }),
    prisma.vehicle.findMany({ orderBy: { name: "asc" } }),
    prisma.driver.findMany({ orderBy: { name: "asc" } }),
    prisma.booking.findMany({
      where: { status: { in: ["CONFIRMED", "PAID"] } },
      include: { customer: true },
      orderBy: { startDate: "asc" },
      take: 50,
    }),
  ]);

  const activeTrips = trips.filter((t) =>
    (ACTIVE_TRIP_STATUSES as readonly string[]).includes(t.status)
  );
  const busyVehicleIds = new Set(activeTrips.map((t) => t.vehicleId).filter(Boolean));
  const busyDriverIds = new Set(activeTrips.map((t) => t.driverId).filter(Boolean));

  const unassigned = trips.filter((t) => t.status === "UNASSIGNED").length;
  const onRoad = trips.filter((t) => t.status === "DISPATCHED" || t.status === "EN_ROUTE").length;
  const completed = trips.filter((t) => t.status === "COMPLETED").length;

  const dayLabel = new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(day);

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Dispatch board</h1>
          <p className="subtitle">Assign vehicles &amp; drivers and track every trip through the day</p>
        </div>
        <div className="day-nav">
          <Link href={`/dispatch?date=${prevParam}`} className="chip">
            ← Prev
          </Link>
          <span className="current-day">{dayLabel}</span>
          <Link href={`/dispatch?date=${nextParam}`} className="chip">
            Next →
          </Link>
          <Link
            href={`/dispatch?date=${todayParam}`}
            className={`chip${dateParam === todayParam ? " active" : ""}`}
          >
            Today
          </Link>
        </div>
      </div>

      {params.error ? <div className="alert-error">⚠ {params.error}</div> : null}

      <div className="stat-grid">
        <div className="stat">
          <div className="stat-label">Trips today</div>
          <div className="stat-value">{trips.length}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Needs assignment</div>
          <div className="stat-value" style={{ color: unassigned > 0 ? "var(--amber)" : undefined }}>
            {unassigned}
          </div>
        </div>
        <div className="stat">
          <div className="stat-label">On the road</div>
          <div className="stat-value">{onRoad}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Completed</div>
          <div className="stat-value">{completed}</div>
        </div>
      </div>

      <div className="card">
        <h2>Trip sheet — {dayLabel}</h2>
        {trips.length === 0 ? (
          <p className="empty">No trips scheduled for this day. Create one below.</p>
        ) : (
          <div className="trip-list">
            {trips.map((trip) => {
              const done = trip.status === "COMPLETED" || trip.status === "CANCELLED";
              const editable = trip.status === "UNASSIGNED" || trip.status === "ASSIGNED";
              return (
                <div key={trip.id} className={`trip-row${done ? " trip-done" : ""}`}>
                  <div className="trip-time">
                    {formatTime(trip.scheduledAt)}
                    {trip.endAt ? <span className="trip-end">→ {formatTime(trip.endAt)}</span> : null}
                  </div>
                  <div className="trip-main">
                    <div className="trip-title">
                      {trip.ref} · {trip.title} <StatusBadge value={trip.status} />
                    </div>
                    <div className="trip-route">
                      {trip.pickup}
                      {trip.dropoff ? ` → ${trip.dropoff}` : ""} · {trip.pax} pax
                      {trip.booking ? (
                        <>
                          {" · "}
                          <Link href={`/bookings/${trip.booking.id}`}>{trip.booking.ref}</Link> (
                          {trip.booking.customer.name})
                        </>
                      ) : null}
                    </div>
                    {trip.notes ? <div className="trip-route">📝 {trip.notes}</div> : null}
                    {!editable && (trip.vehicle || trip.driver) ? (
                      <div className="trip-route">
                        🚌 {trip.vehicle?.name ?? "No vehicle"} · 👤 {trip.driver?.name ?? "No driver"}
                      </div>
                    ) : null}
                  </div>
                  <div className="trip-controls">
                    {editable ? (
                      <form action={assignTrip} className="inline">
                        <input type="hidden" name="id" value={trip.id} />
                        <input type="hidden" name="date" value={dateParam} />
                        <label className="field">
                          Vehicle
                          <select name="vehicleId" defaultValue={trip.vehicleId ?? 0}>
                            <option value={0}>— none —</option>
                            {vehicles.map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.name} ({v.seats})
                                {v.status === "MAINTENANCE" ? " ⚠ maintenance" : ""}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="field">
                          Driver
                          <select name="driverId" defaultValue={trip.driverId ?? 0}>
                            <option value={0}>— none —</option>
                            {drivers.map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.name}
                                {d.status === "OFF_DUTY" ? " ⚠ off duty" : ""}
                              </option>
                            ))}
                          </select>
                        </label>
                        <button type="submit" className="secondary small">
                          Assign
                        </button>
                      </form>
                    ) : null}
                    {!done ? (
                      <div className="trip-actions">
                        {(NEXT_ACTIONS[trip.status] ?? []).map((action) => (
                          <form key={action.status} action={updateTripStatus}>
                            <input type="hidden" name="id" value={trip.id} />
                            <input type="hidden" name="date" value={dateParam} />
                            <input type="hidden" name="status" value={action.status} />
                            <button type="submit" className="small">
                              {action.label}
                            </button>
                          </form>
                        ))}
                        <form action={updateTripStatus}>
                          <input type="hidden" name="id" value={trip.id} />
                          <input type="hidden" name="date" value={dateParam} />
                          <input type="hidden" name="status" value="CANCELLED" />
                          <button type="submit" className="small danger">
                            Cancel
                          </button>
                        </form>
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="two-col">
        <div className="card">
          <h2>New trip</h2>
          <form action={createTrip} className="grid">
            <label className="field field-full">
              Title
              <input type="text" name="title" required placeholder="Airport pickup — Smith party" />
            </label>
            <label className="field">
              Pickup
              <input type="text" name="pickup" required placeholder="Hotel Grand, lobby" />
            </label>
            <label className="field">
              Drop-off
              <input type="text" name="dropoff" placeholder="Airport T2" />
            </label>
            <label className="field">
              Starts
              <input type="datetime-local" name="scheduledAt" required defaultValue={`${dateParam}T09:00`} />
            </label>
            <label className="field">
              Ends (optional)
              <input type="datetime-local" name="endAt" />
            </label>
            <label className="field">
              Passengers
              <input type="number" name="pax" min={1} defaultValue={1} />
            </label>
            <label className="field">
              Booking (optional)
              <select name="bookingId" defaultValue={0}>
                <option value={0}>— none —</option>
                {linkableBookings.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.ref} · {b.customer.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Vehicle (optional)
              <select name="vehicleId" defaultValue={0}>
                <option value={0}>— none —</option>
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({v.seats})
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Driver (optional)
              <select name="driverId" defaultValue={0}>
                <option value={0}>— none —</option>
                {drivers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field field-full">
              Notes
              <input type="text" name="notes" placeholder="Flight LH1302, name sign at arrivals…" />
            </label>
            <div>
              <button type="submit">Create trip</button>
            </div>
          </form>
        </div>

        <div>
          <div className="card">
            <h2>Vehicle availability</h2>
            <div className="resource-list">
              {vehicles.map((v) => (
                <div key={v.id}>
                  <span>
                    {v.name} <span className="trip-route">({v.seats} seats)</span>
                  </span>
                  <StatusBadge
                    value={busyVehicleIds.has(v.id) && v.status === "AVAILABLE" ? "ASSIGNED" : v.status}
                  />
                </div>
              ))}
            </div>
          </div>
          <div className="card">
            <h2>Driver availability</h2>
            <div className="resource-list">
              {drivers.map((d) => (
                <div key={d.id}>
                  <span>
                    {d.name} <span className="trip-route">{d.phone ?? ""}</span>
                  </span>
                  <StatusBadge
                    value={busyDriverIds.has(d.id) && d.status === "AVAILABLE" ? "ASSIGNED" : d.status}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
