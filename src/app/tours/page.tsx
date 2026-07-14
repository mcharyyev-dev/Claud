import { prisma } from "@/lib/db";
import { createTour } from "@/lib/actions";
import { formatMoney } from "@/lib/format";
import { TOUR_TYPES, labelize } from "@/lib/constants";
import { StatusBadge } from "@/components/StatusBadge";

export const dynamic = "force-dynamic";

export default async function ToursPage() {
  const [tours, cities] = await Promise.all([
    prisma.tour.findMany({
      include: {
        city: { include: { country: true } },
        _count: { select: { bookings: true } },
      },
      orderBy: { name: "asc" },
    }),
    prisma.city.findMany({
      include: { country: true },
      orderBy: { name: "asc" },
    }),
  ]);

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Tours &amp; Transfers</h1>
          <p className="subtitle">Your product catalog: tours, transfers, charters, routes</p>
        </div>
      </div>

      <div className="card">
        <h2>New product</h2>
        <form action={createTour} className="grid">
          <label className="field">
            Name
            <input type="text" name="name" required placeholder="City Highlights Tour" />
          </label>
          <label className="field">
            Type
            <select name="type">
              {TOUR_TYPES.map((t) => (
                <option key={t} value={t}>
                  {labelize(t)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Duration (days)
            <input type="number" name="durationDays" min={1} defaultValue={1} />
          </label>
          <label className="field">
            Base price (USD)
            <input type="number" name="basePrice" min={0} step="0.01" defaultValue={0} />
          </label>
          <label className="field">
            Capacity (pax)
            <input type="number" name="capacity" min={0} defaultValue={0} />
          </label>
          <label className="field">
            Destination city
            <select name="cityId" defaultValue={0}>
              <option value={0}>— none —</option>
              {cities.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}, {c.country.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field field-full">
            Description
            <input type="text" name="description" placeholder="Full-day guided tour incl. lunch…" />
          </label>
          <div>
            <button type="submit">Add product</button>
          </div>
        </form>
      </div>

      <div className="card">
        {tours.length === 0 ? (
          <p className="empty">No tours or transfers yet.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Type</th>
                <th>Destination</th>
                <th>Duration</th>
                <th>Base price</th>
                <th>Capacity</th>
                <th>Bookings</th>
              </tr>
            </thead>
            <tbody>
              {tours.map((t) => (
                <tr key={t.id}>
                  <td>
                    <strong>{t.name}</strong>
                    {t.description ? (
                      <div style={{ color: "var(--muted)", fontSize: 13 }}>{t.description}</div>
                    ) : null}
                  </td>
                  <td>
                    <StatusBadge value={t.type} />
                  </td>
                  <td>{t.city ? `${t.city.name}, ${t.city.country.name}` : "—"}</td>
                  <td>
                    {t.durationDays} day{t.durationDays > 1 ? "s" : ""}
                  </td>
                  <td>{formatMoney(t.basePrice)}</td>
                  <td>{t.capacity || "—"}</td>
                  <td>{t._count.bookings}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
