import { prisma } from "@/lib/db";
import { currentTenantId, assignOperation, autoAssignOperation, applyContractPrice } from "@/lib/actions";
import { formatDate } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function DispatchBoard({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const tenantId = await currentTenantId();
  const T = { tenantId, deletedAt: null as null };

  const [unassigned, assigned, drivers, vehicles, guides] = await Promise.all([
    prisma.operation.findMany({
      where: { ...T, driverId: null, status: { in: ["DRAFT", "SCHEDULED", "CONFIRMED"] } },
      include: { program: true, customer: true },
      orderBy: { scheduledAt: "asc" },
    }),
    prisma.operation.findMany({
      where: { ...T, driverId: { not: null }, status: { in: ["SCHEDULED", "CONFIRMED", "IN_PROGRESS"] } },
      include: { program: true, customer: true, driver: true, vehicle: true, guide: true },
      orderBy: { scheduledAt: "asc" },
      take: 50,
    }),
    prisma.driver.findMany({ where: { ...T, status: "ACTIVE" }, orderBy: { fullName: "asc" } }),
    prisma.vehicle.findMany({ where: { ...T, status: "ACTIVE" }, orderBy: { plateNumber: "asc" } }),
    prisma.guide.findMany({ where: { ...T, status: "ACTIVE" }, orderBy: { fullName: "asc" } }),
  ]);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Dispatch</h1>
          <p className="subtitle">
            {unassigned.length} operation(s) need assignment. Hard blocks (off-day, maintenance, expired
            documents, city/vehicle-type ineligibility, double-booking) are enforced on every assignment.
          </p>
        </div>
      </div>

      {sp.error && <div className="alert alert-error">{sp.error}</div>}
      {sp.notice && <div className="alert alert-notice">{sp.notice}</div>}

      <div className="card">
        <h2>Needs assignment</h2>
        {unassigned.length === 0 && <p className="empty">All operations assigned 🎉</p>}
        {unassigned.map((op) => (
          <div key={op.id} className="dispatch-row">
            <div>
              <strong>#{op.id} · {op.program?.name ?? "Ad-hoc trip"}</strong>
              <div className="subtitle">
                {formatDate(op.scheduledAt)} · {op.customer?.name ?? "no customer"} · {op.pax} pax
                {op.price > 0 ? ` · price ${op.price.toLocaleString()} (${op.priceSource.toLowerCase()})` : " · no price set"}
              </div>
            </div>
            <form action={assignOperation} className="dispatch-form">
              <input type="hidden" name="opId" value={op.id} />
              <select name="driverId" required>
                <option value="">Driver…</option>
                {drivers.map((d) => <option key={d.id} value={d.id}>{d.fullName}</option>)}
              </select>
              <select name="vehicleId" required>
                <option value="">Vehicle…</option>
                {vehicles.map((v) => <option key={v.id} value={v.id}>{v.plateNumber}</option>)}
              </select>
              <select name="guideId">
                <option value="">Guide (optional)…</option>
                {guides.map((g) => <option key={g.id} value={g.id}>{g.fullName}</option>)}
              </select>
              <button className="btn btn-primary" type="submit">Assign</button>
            </form>
            <form action={autoAssignOperation} style={{ display: "inline" }}>
              <input type="hidden" name="opId" value={op.id} />
              <button className="btn btn-secondary" type="submit">Auto-assign</button>
            </form>
            <form action={applyContractPrice} style={{ display: "inline" }}>
              <input type="hidden" name="opId" value={op.id} />
              <button className="btn btn-ghost" type="submit">Price from contract</button>
            </form>
          </div>
        ))}
      </div>

      <div className="card">
        <h2>Assigned & upcoming</h2>
        {assigned.length === 0 && <p className="empty">Nothing scheduled.</p>}
        {assigned.length > 0 && (
          <table className="table">
            <thead><tr><th>#</th><th>Date</th><th>Program</th><th>Customer</th><th>Driver</th><th>Vehicle</th><th>Guide</th><th>Status</th></tr></thead>
            <tbody>
              {assigned.map((o) => (
                <tr key={o.id}>
                  <td><a href={`/m/operations/${o.id}`}>#{o.id}</a></td>
                  <td>{formatDate(o.scheduledAt)}</td>
                  <td>{o.program?.name ?? "—"}</td>
                  <td>{o.customer?.name ?? "—"}</td>
                  <td>{o.driver?.fullName}</td>
                  <td>{o.vehicle?.plateNumber ?? "—"}</td>
                  <td>{o.guide?.fullName ?? "—"}</td>
                  <td><span className="badge badge-slate">{o.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
