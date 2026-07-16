import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { StatusBadge } from "@/components/StatusBadge";

export const dynamic = "force-dynamic";

// Tour guide app (Ekskursiýa ýolbaşçysy): assigned programs, timings, groups.
export default async function MyToursPage() {
  const user = await requireUser();
  if (user.role !== "GUIDE") redirect("/");

  const trips = await prisma.trip.findMany({
    where: { guideId: user.id, status: { in: ["ASSIGNED", "ACCEPTED", "STARTED"] } },
    include: {
      booking: {
        include: {
          program: { include: { stops: { orderBy: { seq: "asc" } } } },
          pickupDistrict: { include: { city: true } },
        },
      },
      vehicle: true,
      driver: true,
    },
    orderBy: { plannedStart: "asc" },
  });

  return (
    <>
      <div className="page-header">
        <div>
          <h1>My tours</h1>
          <p className="subtitle">{user.fullName}</p>
        </div>
      </div>

      {trips.length === 0 && <div className="card empty">No upcoming tours assigned.</div>}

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
              <dt>Group size</dt>
              <dd>{t.booking.pax} passengers</dd>
            </div>
            <div>
              <dt>Group</dt>
              <dd>{t.booking.guestName ?? "—"}</dd>
            </div>
            <div>
              <dt>Meeting point</dt>
              <dd>
                {t.booking.pickupDistrict
                  ? `${t.booking.pickupDistrict.city.name} — ${t.booking.pickupDistrict.name}`
                  : "—"}
                {t.booking.pickupDetails ? ` · ${t.booking.pickupDetails}` : ""}
              </dd>
            </div>
            <div>
              <dt>Vehicle / Driver</dt>
              <dd>
                {t.vehicle ? `${t.vehicle.name} (${t.vehicle.plateNumber})` : "—"}
                {t.driver ? ` · ${t.driver.fullName}${t.driver.phone ? ` (${t.driver.phone})` : ""}` : ""}
              </dd>
            </div>
            <div>
              <dt>Languages required</dt>
              <dd>{t.booking.requiredLanguages || "any"}</dd>
            </div>
          </dl>

          {t.booking.program.stops.length > 0 && (
            <ul className="timeline">
              {t.booking.program.stops.map((s) => (
                <li key={s.id}>
                  <div className="when">+{s.offsetMinutes} min</div>
                  {s.title}
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </>
  );
}
