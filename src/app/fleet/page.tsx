import Link from "next/link";
import { prisma } from "@/lib/db";
import { createVehicle } from "@/lib/actions";
import { VEHICLE_TYPES, labelize } from "@/lib/constants";
import { StatusBadge } from "@/components/StatusBadge";

export const dynamic = "force-dynamic";

export default async function FleetPage() {
  const vehicles = await prisma.vehicle.findMany({
    include: { _count: { select: { trips: true, bookings: true } } },
    orderBy: { name: "asc" },
  });

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Fleet</h1>
          <p className="subtitle">
            Vehicles available for dispatch — drivers and guides live under{" "}
            <Link href="/team">Drivers &amp; Guides</Link>
          </p>
        </div>
      </div>

      <div className="card">
        <h2>New vehicle</h2>
        <form action={createVehicle} className="grid">
          <label className="field">
            Name
            <input type="text" name="name" required placeholder="Mercedes Sprinter #2" />
          </label>
          <label className="field">
            Plate number
            <input type="text" name="plateNumber" placeholder="AB 1234" />
          </label>
          <label className="field">
            Type
            <select name="type">
              {VEHICLE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {labelize(t)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Seats
            <input type="number" name="seats" min={0} defaultValue={0} />
          </label>
          <div>
            <button type="submit">Add vehicle</button>
          </div>
        </form>
      </div>

      <div className="card">
        <h2>Vehicles</h2>
        {vehicles.length === 0 ? (
          <p className="empty">No vehicles yet.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Plate</th>
                <th>Type</th>
                <th>Seats</th>
                <th>Trips</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {vehicles.map((v) => (
                <tr key={v.id}>
                  <td>{v.name}</td>
                  <td>{v.plateNumber ?? "—"}</td>
                  <td>{labelize(v.type)}</td>
                  <td>{v.seats}</td>
                  <td>{v._count.trips}</td>
                  <td>
                    <StatusBadge value={v.status} />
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
