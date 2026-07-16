import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser, tenantWhere } from "@/lib/auth";
import { autoDispatch, createBooking } from "@/lib/actions";
import { formatDateTime, formatMoney } from "@/lib/format";
import { StatusBadge } from "@/components/StatusBadge";
import { BOOKING_STATUSES, labelize } from "@/lib/constants";

export const dynamic = "force-dynamic";

export default async function BookingsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const user = await requireUser();
  const { status } = await searchParams;
  const where = { ...tenantWhere(user), ...(status ? { status } : {}) };

  const canManage = ["ADMIN", "OPERATION"].includes(user.role);

  const [bookings, programs, vehicleTypes, contracts, districts] = await Promise.all([
    prisma.booking.findMany({
      where,
      include: { program: true, vehicleType: true, company: true, trips: { include: { driver: true, vehicle: true } } },
      orderBy: { startsAt: "desc" },
      take: 100,
    }),
    canManage && user.companyId
      ? prisma.program.findMany({ where: { companyId: user.companyId, active: true }, orderBy: { name: "asc" } })
      : Promise.resolve([]),
    prisma.vehicleType.findMany({ orderBy: { paxCapacity: "asc" } }),
    canManage && user.companyId
      ? prisma.contract.findMany({ where: { companyId: user.companyId, partyType: "CUSTOMER", status: "ACTIVE" } })
      : Promise.resolve([]),
    prisma.district.findMany({ include: { city: true }, orderBy: { name: "asc" } }),
  ]);

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Bookings</h1>
          <p className="subtitle">
            {user.role === "SUPER_ADMIN" ? "All companies (global view)" : user.companyName}
          </p>
        </div>
      </div>

      <div className="filters">
        <Link href="/bookings" className={`chip ${!status ? "active" : ""}`}>
          All
        </Link>
        {BOOKING_STATUSES.map((s) => (
          <Link key={s} href={`/bookings?status=${s}`} className={`chip ${status === s ? "active" : ""}`}>
            {labelize(s)}
          </Link>
        ))}
      </div>

      <div className="card">
        {bookings.length === 0 ? (
          <p className="empty">No bookings.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Ref</th>
                {user.role === "SUPER_ADMIN" && <th>Company</th>}
                <th>Program</th>
                <th>Start</th>
                <th>Pax</th>
                <th>Vehicle type</th>
                <th>Net (AED)</th>
                <th>Status</th>
                {canManage && <th></th>}
              </tr>
            </thead>
            <tbody>
              {bookings.map((b) => (
                <tr key={b.id}>
                  <td>
                    <Link href={`/bookings/${b.id}`}>{b.ref}</Link>
                  </td>
                  {user.role === "SUPER_ADMIN" && <td>{b.company.name}</td>}
                  <td>{b.program.name}</td>
                  <td>{formatDateTime(b.startsAt)}</td>
                  <td>{b.pax}</td>
                  <td>{b.vehicleType.name}</td>
                  <td>{formatMoney(b.priceNet)}</td>
                  <td>
                    <StatusBadge value={b.status} />
                  </td>
                  {canManage && (
                    <td>
                      {b.status === "CONFIRMED" && (
                        <form action={autoDispatch}>
                          <input type="hidden" name="bookingId" value={b.id} />
                          <button style={{ padding: "4px 10px", fontSize: 12 }}>⚡ Auto-dispatch</button>
                        </form>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {canManage && (
        <div className="card">
          <h2>New booking</h2>
          <form action={createBooking} className="grid">
            <label className="field">
              Program
              <select name="programId" required>
                {programs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Vehicle type (blank = program default)
              <select name="vehicleTypeId" defaultValue="">
                <option value="">Program default</option>
                {vehicleTypes.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.paxCapacity} pax)
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Start
              <input name="startsAt" type="datetime-local" required />
            </label>
            <label className="field">
              Pax
              <input name="pax" type="number" min={1} defaultValue={2} />
            </label>
            <label className="field">
              Customer contract (optional)
              <select name="contractId" defaultValue="">
                <option value="">Walk-in / direct</option>
                {contracts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.partyName}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Pickup district
              <select name="pickupDistrictId" defaultValue="">
                <option value="">—</option>
                {districts.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.city.name} — {d.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Pickup details
              <input name="pickupDetails" placeholder="Hotel, flight number…" />
            </label>
            <label className="field">
              Guest name
              <input name="guestName" />
            </label>
            <label className="field">
              Required languages (csv)
              <input name="requiredLanguages" placeholder="ru or en,ar" />
            </label>
            <label className="field">
              Preferred languages (csv)
              <input name="preferredLanguages" placeholder="tk" />
            </label>
            <button>Create booking</button>
          </form>
        </div>
      )}
    </>
  );
}
