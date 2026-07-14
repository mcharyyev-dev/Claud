import { prisma } from "@/lib/db";
import { createCity, createCountry, createRegion } from "@/lib/actions";

export const dynamic = "force-dynamic";

export default async function DestinationsPage() {
  const countries = await prisma.country.findMany({
    include: {
      regions: {
        include: { _count: { select: { cities: true } } },
        orderBy: { name: "asc" },
      },
      cities: {
        include: {
          region: true,
          _count: { select: { tours: true, tripsFrom: true, tripsTo: true } },
        },
        orderBy: { name: "asc" },
      },
    },
    orderBy: { name: "asc" },
  });

  const allRegions = countries.flatMap((c) =>
    c.regions.map((r) => ({ ...r, countryName: c.name }))
  );

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Destinations</h1>
          <p className="subtitle">
            Manage the countries, regions and cities you operate in
          </p>
        </div>
      </div>

      <div className="two-col">
        <div className="card">
          <h2>New country</h2>
          <form action={createCountry} className="grid">
            <label className="field">
              Name
              <input type="text" name="name" required placeholder="Turkmenistan" />
            </label>
            <label className="field">
              ISO code
              <input type="text" name="code" maxLength={3} placeholder="TM" />
            </label>
            <div>
              <button type="submit">Add country</button>
            </div>
          </form>
        </div>

        <div className="card">
          <h2>New region</h2>
          {countries.length === 0 ? (
            <p className="empty">Add a country first.</p>
          ) : (
            <form action={createRegion} className="grid">
              <label className="field">
                Name
                <input type="text" name="name" required placeholder="Ahal" />
              </label>
              <label className="field">
                Country
                <select name="countryId" required>
                  {countries.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <div>
                <button type="submit">Add region</button>
              </div>
            </form>
          )}
        </div>
      </div>

      <div className="card">
        <h2>New city</h2>
        {countries.length === 0 ? (
          <p className="empty">Add a country first.</p>
        ) : (
          <form action={createCity} className="grid">
            <label className="field">
              Name
              <input type="text" name="name" required placeholder="Ashgabat" />
            </label>
            <label className="field">
              Country
              <select name="countryId" required>
                {countries.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Region (optional)
              <select name="regionId" defaultValue={0}>
                <option value={0}>— none —</option>
                {allRegions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.countryName})
                  </option>
                ))}
              </select>
            </label>
            <div>
              <button type="submit">Add city</button>
            </div>
          </form>
        )}
      </div>

      {countries.length === 0 ? (
        <div className="card">
          <p className="empty">No destinations yet — add your first country above.</p>
        </div>
      ) : (
        countries.map((country) => (
          <div className="card" key={country.id}>
            <h2>
              {country.name}
              {country.code ? ` (${country.code})` : ""}
            </h2>
            <p className="subtitle" style={{ marginBottom: 10 }}>
              {country.regions.length} region{country.regions.length === 1 ? "" : "s"} ·{" "}
              {country.cities.length} cit{country.cities.length === 1 ? "y" : "ies"}
            </p>
            {country.cities.length === 0 ? (
              <p className="empty">No cities in this country yet.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>City</th>
                    <th>Region</th>
                    <th>Tours based here</th>
                    <th>Trips (from / to)</th>
                  </tr>
                </thead>
                <tbody>
                  {country.cities.map((city) => (
                    <tr key={city.id}>
                      <td>{city.name}</td>
                      <td>{city.region?.name ?? "—"}</td>
                      <td>{city._count.tours}</td>
                      <td>
                        {city._count.tripsFrom} / {city._count.tripsTo}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        ))
      )}
    </>
  );
}
