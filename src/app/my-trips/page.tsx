import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { updateTripStatus } from "@/lib/actions";
import { formatDateTime } from "@/lib/format";
import { StatusBadge } from "@/components/StatusBadge";

export const dynamic = "force-dynamic";

// Driver app (Şofýor): assigned trips, route, passenger count, status updates.
export default async function MyTripsPage() {
  const user = await requireUser();
  if (user.role !== "DRIVER") redirect("/");

  const trips = await prisma.trip.findMany({
    where: { driverId: user.id, status: { in: ["ASSIGNED", "ACCEPTED", "STARTED"] } },
    include: {
      booking: {
        include: {
          program: { include: { stops: { orderBy: { seq: "asc" } } } },
          pickupDistrict: { include: { city: true } },
        },
      },
      vehicle: true,
      guide: true,
    },
    orderBy: { plannedStart: "asc" },
  });

  const done = await prisma.trip.count({ where: { driverId: user.id, status: "COMPLETED" } });

  return (
    <>
      <div className="page-header">
        <div>
          <h1>My trips</h1>
          <p className="subtitle">
            {user.fullName} · {done} completed all-time
          </p>
        </div>
      </div>

      {trips.length === 0 && <div className="card empty">No upcoming trips assigned.</div>}

      {trips.map((t) => (
        <div className="card" key={t.id}>
          <div className="page-header" style={{ marginBottom: 8 }}>
            <div>
              <h2 style={{ marginBottom: 2 }}>
                {t.booking.ref} — {t.booking.program.name}
              </h2>
              <p className="subtitle">
                {formatDateTime(t.plannedStart)} → {formatDateTime(t.plannedEnd)}
              </p>
            </div>
            <StatusBadge value={t.status} />
          </div>
          <dl className="meta-list" style={{ marginBottom: 12 }}>
            <div>
              <dt>Vehicle</dt>
              <dd>{t.vehicle ? `${t.vehicle.name} (${t.vehicle.plateNumber})` : "—"}</dd>
            </div>
            <div>
              <dt>Pickup</dt>
              <dd>
                {t.booking.pickupDistrict
                  ? `${t.booking.pickupDistrict.city.name} — ${t.booking.pickupDistrict.name}`
                  : "—"}
                {t.booking.pickupDetails ? ` · ${t.booking.pickupDetails}` : ""}
              </dd>
            </div>
            <div>
              <dt>Passengers</dt>
              <dd>{t.booking.pax}</dd>
            </div>
            <div>
              <dt>Guest</dt>
              <dd>
                {t.booking.guestName ?? "—"}
                {t.booking.guestPhone ? ` · ${t.booking.guestPhone}` : ""}
              </dd>
            </div>
            <div>
              <dt>Tour guide</dt>
              <dd>{t.guide ? `${t.guide.fullName}${t.guide.phone ? ` · ${t.guide.phone}` : ""}` : "no guide"}</dd>
            </div>
          </dl>

          {t.booking.program.stops.length > 0 && (
            <ul className="timeline" style={{ marginBottom: 12 }}>
              {t.booking.program.stops.map((s) => (
                <li key={s.id}>
                  <div className="when">+{s.offsetMinutes} min</div>
                  {s.title}
                </li>
              ))}
            </ul>
          )}

          <div style={{ display: "flex", gap: 8 }}>
            {t.status === "ASSIGNED" && (
              <form action={updateTripStatus}>
                <input type="hidden" name="tripId" value={t.id} />
                <input type="hidden" name="status" value="ACCEPTED" />
                <button>Accept trip</button>
              </form>
            )}
            {t.status === "ACCEPTED" && (
              <form action={updateTripStatus}>
                <input type="hidden" name="tripId" value={t.id} />
                <input type="hidden" name="status" value="STARTED" />
                <button>Start trip</button>
              </form>
            )}
            {t.status === "STARTED" && (
              <form action={updateTripStatus}>
                <input type="hidden" name="tripId" value={t.id} />
                <input type="hidden" name="status" value="COMPLETED" />
                <button>Complete trip</button>
              </form>
            )}
          </div>
        </div>
      ))}
    </>
  );
}
