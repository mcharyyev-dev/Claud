import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser, tenantWhere } from "@/lib/auth";
import { createVehicle, setVehicleStatus } from "@/lib/actions";
import { formatDateTime } from "@/lib/format";
import { StatusBadge } from "@/components/StatusBadge";

export const dynamic = "force-dynamic";

export default async function FleetPage() {
  const user = await requireUser();
  if (!["ADMIN", "OPERATION", "SUPER_ADMIN"].includes(user.role)) redirect("/");

  const now = new Date();
  const [vehicles, types] = await Promise.all([
    prisma.vehicle.findMany({
      where: tenantWhere(user),
      include: {
        type: true,
        company: true,
        trips: {
          where: { status: { in: ["ASSIGNED", "ACCEPTED", "STARTED"] }, plannedEnd: { gte: now } },
          include: { booking: { include: { program: true, pickupDistrict: true } }, driver: true },
          orderBy: { plannedStart: "asc" },
          take: 1,
        },
      },
      orderBy: { name: "asc" },
    }),
    prisma.vehicleType.findMany({ orderBy: { paxCapacity: "asc" } }),
  ]);

  const canManage = ["ADMIN", "OPERATION"].includes(user.role);

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Fleet</h1>
          <p className="subtitle">Vehicle inventory, real-time schedule and destinations</p>
        </div>
      </div>

      <div className="card">
        <table>
          <thead>
            <tr>
              <th>Vehicle</th>
              {user.role === "SUPER_ADMIN" && <th>Company</th>}
              <th>Plate</th>
              <th>Type</th>
              <th>Capacity</th>
              <th>Status</th>
              <th>Next assignment (nirä gitmeli)</th>
              {canManage && <th></th>}
            </tr>
          </thead>
          <tbody>
            {vehicles.map((v) => {
              const next = v.trips[0];
              return (
                <tr key={v.id}>
                  <td>{v.name}</td>
                  {user.role === "SUPER_ADMIN" && <td>{v.company.name}</td>}
                  <td>{v.plateNumber}</td>
                  <td>{v.type.name}</td>
                  <td>{v.paxCapacity ?? v.type.paxCapacity} pax</td>
                  <td>
                    <StatusBadge value={v.status} />
                  </td>
                  <td>
                    {next ? (
                      <>
                        {next.booking.program.name}
                        {next.booking.pickupDistrict ? ` — ${next.booking.pickupDistrict.name}` : ""}
                        <div className="subtitle">
                          {formatDateTime(next.plannedStart)} · {next.driver?.fullName ?? "no driver"}
                        </div>
                      </>
                    ) : (
                      <span className="subtitle">Idle</span>
                    )}
                  </td>
                  {canManage && (
                    <td>
                      <form action={setVehicleStatus} className="inline">
                        <input type="hidden" name="id" value={v.id} />
                        <input
                          type="hidden"
                          name="status"
                          value={v.status === "MAINTENANCE" ? "ACTIVE" : "MAINTENANCE"}
                        />
                        <button className="secondary" style={{ padding: "4px 10px", fontSize: 12 }}>
                          {v.status === "MAINTENANCE" ? "Back to service" : "To maintenance"}
                        </button>
                      </form>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {canManage && (
        <div className="card">
          <h2>Add vehicle</h2>
          <form action={createVehicle} className="grid">
            <label className="field">
              Name
              <input name="name" required placeholder="Coaster #3" />
            </label>
            <label className="field">
              Plate number
              <input name="plateNumber" required placeholder="DXB E 12345" />
            </label>
            <label className="field">
              Type
              <select name="vehicleTypeId" required>
                {types.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.paxCapacity} pax, {t.licenseClass})
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Capacity override (optional)
              <input name="paxCapacity" type="number" min={1} />
            </label>
            <button>Add vehicle</button>
          </form>
        </div>
      )}
    </>
  );
}
