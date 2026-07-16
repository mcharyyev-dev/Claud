import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { registerCompany } from "@/lib/actions";
import { formatDate, formatMoney } from "@/lib/format";
import { StatusBadge } from "@/components/StatusBadge";

// Super Admin (Umumy Admin): the global database — every registered company,
// its staff and admins, and platform-wide volume.
export default async function AdminPage() {
  const user = await requireUser();
  if (user.role !== "SUPER_ADMIN") redirect("/");

  const companies = await prisma.company.findMany({
    include: {
      users: { orderBy: { role: "asc" } },
      _count: { select: { vehicles: true, bookings: true, programs: true } },
    },
    orderBy: { createdAt: "asc" },
  });
  const revenue = await prisma.booking.groupBy({
    by: ["companyId"],
    where: { status: { in: ["DISPATCHED", "IN_PROGRESS", "COMPLETED"] } },
    _sum: { priceNet: true },
  });
  const revenueByCompany = new Map(revenue.map((r) => [r.companyId, r._sum.priceNet ?? 0]));
  const totalUsers = companies.reduce((s, c) => s + c.users.length, 0);

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Platform — Global Database</h1>
          <p className="subtitle">All registered companies, their staff and admins</p>
        </div>
      </div>

      <div className="stat-grid">
        <div className="stat">
          <div className="stat-label">Companies</div>
          <div className="stat-value">{companies.length}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Company users</div>
          <div className="stat-value">{totalUsers}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Total booked revenue (net)</div>
          <div className="stat-value">
            {formatMoney([...revenueByCompany.values()].reduce((s, v) => s + v, 0))}
          </div>
        </div>
      </div>

      {companies.map((c) => (
        <div className="card" key={c.id}>
          <div className="page-header" style={{ marginBottom: 10 }}>
            <div>
              <h2 style={{ marginBottom: 2 }}>{c.name}</h2>
              <p className="subtitle">
                TRN {c.trn ?? "—"} · License {c.tradeLicenseNo ?? "—"} · Registered {formatDate(c.createdAt)}
              </p>
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <StatusBadge value={c.status} />
              <span className="badge badge-slate">{c._count.vehicles} vehicles</span>
              <span className="badge badge-slate">{c._count.programs} programs</span>
              <span className="badge badge-slate">{c._count.bookings} bookings</span>
              <span className="badge badge-green">
                {formatMoney(revenueByCompany.get(c.id) ?? 0)} net
              </span>
            </div>
          </div>
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Role</th>
                <th>Email</th>
                <th>Phone</th>
                <th>Languages</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {c.users.map((u) => (
                <tr key={u.id}>
                  <td>{u.fullName}</td>
                  <td>
                    <StatusBadge value={u.role} />
                  </td>
                  <td>{u.email}</td>
                  <td>{u.phone ?? "—"}</td>
                  <td>{u.languages}</td>
                  <td>
                    <StatusBadge value={u.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}

      <div className="card">
        <h2>Register a new company (firma)</h2>
        <form action={registerCompany} className="grid">
          <label className="field">
            Company name
            <input name="name" required />
          </label>
          <label className="field">
            TRN (VAT)
            <input name="trn" />
          </label>
          <label className="field">
            Trade license no.
            <input name="tradeLicenseNo" />
          </label>
          <label className="field">
            Admin full name
            <input name="adminName" required />
          </label>
          <label className="field">
            Admin email
            <input name="adminEmail" type="email" required />
          </label>
          <label className="field">
            Admin password
            <input name="adminPassword" type="text" placeholder="changeme123" />
          </label>
          <button>Register company</button>
        </form>
      </div>
    </>
  );
}
