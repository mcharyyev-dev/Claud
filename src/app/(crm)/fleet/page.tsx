import { prisma } from "@/lib/db";
import { createDriver, createVehicle } from "@/lib/actions";
import { VEHICLE_TYPES, labelize } from "@/lib/constants";
import { StatusBadge } from "@/components/StatusBadge";

export const dynamic = "force-dynamic";

export default async function FleetPage() {
  const [vehicles, drivers] = await Promise.all([
    prisma.vehicle.findMany({ orderBy: { name: "asc" } }),
    prisma.driver.findMany({ orderBy: { name: "asc" } }),
  ]);

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Fleet &amp; Drivers</h1>
          <p className="subtitle">Vehicles and drivers available for assignment</p>
        </div>
      </div>

      <div className="two-col">
        <div>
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
                      <td>
                        <StatusBadge value={v.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        <div>
          <div className="card">
            <h2>New driver</h2>
            <form action={createDriver} className="grid">
              <label className="field">
                Name
                <input type="text" name="name" required placeholder="Ali Rahman" />
              </label>
              <label className="field">
                Phone
                <input type="text" name="phone" placeholder="+1 555 0101" />
              </label>
              <label className="field">
                License no.
                <input type="text" name="licenseNo" placeholder="D-458812" />
              </label>
              <div>
                <button type="submit">Add driver</button>
              </div>
            </form>
          </div>

          <div className="card">
            <h2>Drivers</h2>
            {drivers.length === 0 ? (
              <p className="empty">No drivers yet.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Phone</th>
                    <th>License</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {drivers.map((d) => (
                    <tr key={d.id}>
                      <td>{d.name}</td>
                      <td>{d.phone ?? "—"}</td>
                      <td>{d.licenseNo ?? "—"}</td>
                      <td>
                        <StatusBadge value={d.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
