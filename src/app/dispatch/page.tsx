import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser, tenantWhere } from "@/lib/auth";
import { autoDispatch } from "@/lib/actions";
import { formatDateTime } from "@/lib/format";
import { StatusBadge } from "@/components/StatusBadge";

export const dynamic = "force-dynamic";

// Daily dispatch board: what needs assigning, and who is out on the road.
export default async function DispatchPage() {
  const user = await requireUser();
  if (!["ADMIN", "OPERATION", "SUPER_ADMIN"].includes(user.role)) redirect("/");

  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const horizon = new Date(startOfDay.getTime() + 3 * 86_400_000);

  const [pending, trips] = await Promise.all([
    prisma.booking.findMany({
      where: { ...tenantWhere(user), status: "CONFIRMED" },
      include: { program: true, vehicleType: true },
      orderBy: { startsAt: "asc" },
    }),
    prisma.trip.findMany({
      where: {
        ...tenantWhere(user),
        plannedStart: { gte: startOfDay, lt: horizon },
        status: { not: "CANCELLED" },
      },
      include: {
        booking: { include: { program: true, pickupDistrict: true } },
        vehicle: true,
        driver: true,
        guide: true,
      },
      orderBy: { plannedStart: "asc" },
    }),
  ]);

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Dispatch board</h1>
          <p className="subtitle">Smart automated assignment of vehicles, drivers and guides</p>
        </div>
      </div>

      <div className="card">
        <h2>
          Awaiting dispatch{" "}
          <span className={`badge ${pending.length ? "badge-amber" : "badge-green"}`}>{pending.length}</span>
        </h2>
        {pending.length === 0 ? (
          <p className="empty">Queue is clear — every confirmed booking has a crew.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Ref</th>
                <th>Program</th>
                <th>Start</th>
                <th>Pax</th>
                <th>Needs</th>
                <th>Languages</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {pending.map((b) => (
                <tr key={b.id}>
                  <td>
                    <Link href={`/bookings/${b.id}`}>{b.ref}</Link>
                  </td>
                  <td>{b.program.name}</td>
                  <td>{formatDateTime(b.startsAt)}</td>
                  <td>{b.pax}</td>
                  <td>
                    {b.vehicleType.name}
                    {b.program.requiresGuide ? " + guide" : ""}
                  </td>
                  <td>{b.requiredLanguages || "any"}</td>
                  <td>
                    <form action={autoDispatch}>
                      <input type="hidden" name="bookingId" value={b.id} />
                      <button style={{ padding: "4px 10px", fontSize: 12 }}>⚡ Auto-dispatch</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="card">
        <h2>Scheduled trips (next 3 days)</h2>
        {trips.length === 0 ? (
          <p className="empty">No trips scheduled.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Start</th>
                <th>Ref / Program</th>
                <th>Pickup</th>
                <th>Vehicle</th>
                <th>Driver</th>
                <th>Guide</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {trips.map((t) => (
                <tr key={t.id}>
                  <td>{formatDateTime(t.plannedStart)}</td>
                  <td>
                    <Link href={`/bookings/${t.bookingId}`}>{t.booking.ref}</Link>
                    <div className="subtitle">{t.booking.program.name}</div>
                  </td>
                  <td>{t.booking.pickupDistrict?.name ?? "—"}</td>
                  <td>{t.vehicle ? `${t.vehicle.name}` : "—"}</td>
                  <td>{t.driver?.fullName ?? "—"}</td>
                  <td>{t.guide?.fullName ?? "—"}</td>
                  <td>
                    <StatusBadge value={t.status} />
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
