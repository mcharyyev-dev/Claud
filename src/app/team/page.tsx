import { prisma } from "@/lib/db";
import {
  createDriver,
  createGuide,
  updateDriverStatus,
  updateGuideStatus,
} from "@/lib/actions";
import { DRIVER_STATUSES, GUIDE_STATUSES, labelize } from "@/lib/constants";
import { StatusBadge } from "@/components/StatusBadge";

export const dynamic = "force-dynamic";

export default async function TeamPage() {
  const [drivers, guides] = await Promise.all([
    prisma.driver.findMany({
      include: { _count: { select: { trips: true } } },
      orderBy: { name: "asc" },
    }),
    prisma.guide.findMany({
      include: { _count: { select: { trips: true } } },
      orderBy: { name: "asc" },
    }),
  ]);

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Drivers &amp; Guides</h1>
          <p className="subtitle">Your field team: drivers and tour guides</p>
        </div>
      </div>

      <div className="two-col">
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
                <input type="text" name="phone" placeholder="+993 65 000001" />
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
                    <th>Trips</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {drivers.map((d) => (
                    <tr key={d.id}>
                      <td>{d.name}</td>
                      <td>{d.phone ?? "—"}</td>
                      <td>{d.licenseNo ?? "—"}</td>
                      <td>{d._count.trips}</td>
                      <td>
                        <StatusBadge value={d.status} />
                        <form action={updateDriverStatus} className="inline" style={{ marginTop: 6 }}>
                          <input type="hidden" name="id" value={d.id} />
                          <select name="status" defaultValue={d.status}>
                            {DRIVER_STATUSES.map((s) => (
                              <option key={s} value={s}>
                                {labelize(s)}
                              </option>
                            ))}
                          </select>
                          <button type="submit" className="secondary">
                            Set
                          </button>
                        </form>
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
            <h2>New tour guide</h2>
            <form action={createGuide} className="grid">
              <label className="field">
                Name
                <input type="text" name="name" required placeholder="Aina Berdiyeva" />
              </label>
              <label className="field">
                Phone
                <input type="text" name="phone" placeholder="+993 65 000002" />
              </label>
              <label className="field">
                Languages
                <input type="text" name="languages" placeholder="English, Russian, Turkmen" />
              </label>
              <div>
                <button type="submit">Add guide</button>
              </div>
            </form>
          </div>

          <div className="card">
            <h2>Tour guides</h2>
            {guides.length === 0 ? (
              <p className="empty">No tour guides yet.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Phone</th>
                    <th>Languages</th>
                    <th>Trips</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {guides.map((g) => (
                    <tr key={g.id}>
                      <td>{g.name}</td>
                      <td>{g.phone ?? "—"}</td>
                      <td>{g.languages ?? "—"}</td>
                      <td>{g._count.trips}</td>
                      <td>
                        <StatusBadge value={g.status} />
                        <form action={updateGuideStatus} className="inline" style={{ marginTop: 6 }}>
                          <input type="hidden" name="id" value={g.id} />
                          <select name="status" defaultValue={g.status}>
                            {GUIDE_STATUSES.map((s) => (
                              <option key={s} value={s}>
                                {labelize(s)}
                              </option>
                            ))}
                          </select>
                          <button type="submit" className="secondary">
                            Set
                          </button>
                        </form>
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
