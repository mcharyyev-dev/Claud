import Link from "next/link";
import { prisma } from "@/lib/db";
import { currentTenantId } from "@/lib/actions";
import { formatMoney, formatDate } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Dashboard() {
  const tenantId = await currentTenantId();
  const company = await prisma.company.findUnique({ where: { id: tenantId } });
  const cur = company?.currency ?? "AED";
  const now = new Date();
  const today = new Date(now); today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today); tomorrow.setDate(tomorrow.getDate() + 1);
  const soon = new Date(today); soon.setDate(soon.getDate() + 30);
  const T = { tenantId, deletedAt: null as null };

  const [
    fleetActive, fleetMaint, fleetOut,
    driversActive, guidesActive,
    todaysOps, upcomingOps, unassigned,
    revenueAgg, expenseAgg,
    overdueInvoices, receivableAgg,
    regExpiring, insExpiring, licExpiring, guideLicExpiring, visaExpiring, contractsExpiring,
    offToday, maintDue,
    topCustomers,
  ] = await Promise.all([
    prisma.vehicle.count({ where: { ...T, status: "ACTIVE" } }),
    prisma.vehicle.count({ where: { ...T, status: "MAINTENANCE" } }),
    prisma.vehicle.count({ where: { ...T, status: "OUT_OF_SERVICE" } }),
    prisma.driver.count({ where: { ...T, status: "ACTIVE" } }),
    prisma.guide.count({ where: { ...T, status: "ACTIVE" } }),
    prisma.operation.findMany({
      where: { ...T, scheduledAt: { gte: today, lt: tomorrow } },
      include: { program: true, driver: true, vehicle: true, customer: true },
      orderBy: { scheduledAt: "asc" },
    }),
    prisma.operation.count({ where: { ...T, scheduledAt: { gte: tomorrow }, status: { in: ["SCHEDULED", "CONFIRMED"] } } }),
    prisma.operation.count({ where: { ...T, driverId: null, status: { in: ["DRAFT", "SCHEDULED", "CONFIRMED"] } } }),
    prisma.operation.aggregate({ _sum: { price: true }, where: { ...T, status: "COMPLETED" } }),
    prisma.expense.aggregate({ _sum: { amount: true }, where: { ...T, status: { in: ["APPROVED", "PAID"] } } }),
    prisma.invoice.count({ where: { ...T, status: { not: "PAID" }, dueDate: { lt: today } } }),
    prisma.invoice.aggregate({ _sum: { total: true, amountPaid: true }, where: { ...T, status: { not: "PAID" } } }),
    prisma.vehicle.findMany({ where: { ...T, registrationExp: { lte: soon } } }),
    prisma.vehicle.findMany({ where: { ...T, insuranceExp: { lte: soon } } }),
    prisma.driver.findMany({ where: { ...T, licenseExp: { lte: soon } } }),
    prisma.guide.findMany({ where: { ...T, licenseExp: { lte: soon } } }),
    prisma.employee.findMany({ where: { ...T, visaExp: { lte: soon } } }),
    prisma.contract.findMany({ where: { ...T, status: "ACTIVE", endDate: { lte: soon } } }),
    prisma.offDay.findMany({
      where: { ...T, status: "APPROVED", startDate: { lt: tomorrow }, endDate: { gte: today } },
      include: { driver: true, guide: true },
    }),
    prisma.maintenance.findMany({ where: { ...T, status: { in: ["DUE", "OVERDUE"] } }, include: { vehicle: true } }),
    prisma.operation.groupBy({
      by: ["customerId"], _sum: { price: true }, _count: true,
      where: { ...T, status: "COMPLETED", customerId: { not: null } },
      orderBy: { _sum: { price: "desc" } }, take: 5,
    }),
  ]);

  const customerNames = new Map(
    (await prisma.customer.findMany({ where: { tenantId }, select: { id: true, name: true } })).map((c) => [c.id, c.name])
  );

  const alerts: { text: string; href: string }[] = [];
  for (const v of regExpiring) alerts.push({ text: `Vehicle ${v.plateNumber}: registration expires ${formatDate(v.registrationExp!)}`, href: `/m/vehicles/${v.id}` });
  for (const v of insExpiring) alerts.push({ text: `Vehicle ${v.plateNumber}: insurance expires ${formatDate(v.insuranceExp!)}`, href: `/m/vehicles/${v.id}` });
  for (const d of licExpiring) alerts.push({ text: `Driver ${d.fullName}: license expires ${formatDate(d.licenseExp!)}`, href: `/m/drivers/${d.id}` });
  for (const g of guideLicExpiring) alerts.push({ text: `Guide ${g.fullName}: license expires ${formatDate(g.licenseExp!)}`, href: `/m/guides/${g.id}` });
  for (const e of visaExpiring) alerts.push({ text: `Employee ${e.fullName}: visa expires ${formatDate(e.visaExp!)}`, href: `/m/employees/${e.id}` });
  for (const c of contractsExpiring) alerts.push({ text: `Contract ${c.reference} expires ${formatDate(c.endDate!)}`, href: `/m/contracts/${c.id}` });
  for (const m of maintDue) alerts.push({ text: `Vehicle ${m.vehicle.plateNumber}: maintenance ${m.status.toLowerCase()} (${m.type})`, href: `/m/maintenance/${m.id}` });

  const outstanding = (receivableAgg._sum.total ?? 0) - (receivableAgg._sum.amountPaid ?? 0);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Dashboard</h1>
          <p className="subtitle">{company?.name ?? "—"} · {formatDate(now)}</p>
        </div>
        <Link className="btn btn-primary" href="/dispatch">Dispatch board</Link>
      </div>

      <div className="stat-grid">
        <div className="stat"><div className="stat-value">{formatMoney(revenueAgg._sum.price ?? 0, cur)}</div><div className="stat-label">Revenue (completed ops)</div></div>
        <div className="stat"><div className="stat-value">{formatMoney(expenseAgg._sum.amount ?? 0, cur)}</div><div className="stat-label">Expenses (approved/paid)</div></div>
        <div className="stat"><div className="stat-value">{formatMoney(outstanding, cur)}</div><div className="stat-label">Receivables outstanding</div></div>
        <div className="stat"><div className="stat-value">{overdueInvoices}</div><div className="stat-label">Overdue invoices</div></div>
        <div className="stat"><div className="stat-value">{fleetActive} / {fleetMaint} / {fleetOut}</div><div className="stat-label">Fleet: active / maint. / out</div></div>
        <div className="stat"><div className="stat-value">{driversActive} + {guidesActive}</div><div className="stat-label">Active drivers + guides</div></div>
        <div className="stat"><div className="stat-value">{todaysOps.length}</div><div className="stat-label">Operations today</div></div>
        <div className="stat"><div className="stat-value">{unassigned}</div><div className="stat-label">Ops needing assignment</div></div>
      </div>

      <div className="two-col">
        <div className="card">
          <h2>Today&apos;s operations</h2>
          {todaysOps.length === 0 && <p className="empty">Nothing scheduled today.</p>}
          {todaysOps.length > 0 && (
            <table className="table">
              <thead><tr><th>Program</th><th>Customer</th><th>Driver</th><th>Vehicle</th><th>Status</th></tr></thead>
              <tbody>
                {todaysOps.map((o) => (
                  <tr key={o.id}>
                    <td><Link href={`/m/operations/${o.id}`}>{o.program?.name ?? `Op #${o.id}`}</Link></td>
                    <td>{o.customer?.name ?? "—"}</td>
                    <td>{o.driver?.fullName ?? "unassigned"}</td>
                    <td>{o.vehicle?.plateNumber ?? "—"}</td>
                    <td><span className="badge badge-slate">{o.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p style={{ marginTop: 8 }}>{upcomingOps} upcoming operation(s) after today.</p>
        </div>

        <div className="card">
          <h2>Expiry & maintenance alerts (30 days)</h2>
          {alerts.length === 0 && <p className="empty">No alerts — all documents valid.</p>}
          <ul className="meta-list">
            {alerts.slice(0, 12).map((a, i) => (
              <li key={i}><Link href={a.href}>⚠ {a.text}</Link></li>
            ))}
          </ul>
        </div>
      </div>

      <div className="two-col">
        <div className="card">
          <h2>Off today</h2>
          {offToday.length === 0 && <p className="empty">Everyone available.</p>}
          <ul className="meta-list">
            {offToday.map((o) => (
              <li key={o.id}>{o.driver?.fullName ?? o.guide?.fullName ?? "—"} — {o.type} ({formatDate(o.startDate)} → {formatDate(o.endDate)})</li>
            ))}
          </ul>
        </div>

        <div className="card">
          <h2>Top customers by revenue</h2>
          {topCustomers.length === 0 && <p className="empty">No completed operations yet.</p>}
          <ul className="meta-list">
            {topCustomers.map((t) => (
              <li key={t.customerId}>
                {customerNames.get(t.customerId!) ?? `#${t.customerId}`} — {formatMoney(t._sum.price ?? 0, cur)} · {t._count} trips
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
