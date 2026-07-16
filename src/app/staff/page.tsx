import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser, tenantWhere } from "@/lib/auth";
import { createStaff } from "@/lib/actions";
import { formatDateTime } from "@/lib/format";
import { StatusBadge } from "@/components/StatusBadge";
import { STAFF_ROLES, labelize } from "@/lib/constants";

export const dynamic = "force-dynamic";

export default async function StaffPage() {
  const user = await requireUser();
  if (!["ADMIN", "SUPER_ADMIN"].includes(user.role)) redirect("/");

  const now = new Date();
  const staff = await prisma.user.findMany({
    where: { ...tenantWhere(user), role: { not: "SUPER_ADMIN" } },
    include: {
      company: true,
      driverProfile: true,
      guideProfile: true,
      driverTrips: {
        where: { status: { in: ["ASSIGNED", "ACCEPTED", "STARTED"] }, plannedEnd: { gte: now } },
        include: { booking: { include: { program: true, pickupDistrict: true } } },
        orderBy: { plannedStart: "asc" },
        take: 1,
      },
      guideTrips: {
        where: { status: { in: ["ASSIGNED", "ACCEPTED", "STARTED"] }, plannedEnd: { gte: now } },
        include: { booking: { include: { program: true, pickupDistrict: true } } },
        orderBy: { plannedStart: "asc" },
        take: 1,
      },
    },
    orderBy: [{ role: "asc" }, { fullName: "asc" }],
  });

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Staff</h1>
          <p className="subtitle">Drivers, guides and office staff with live assignments</p>
        </div>
      </div>

      <div className="card">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              {user.role === "SUPER_ADMIN" && <th>Company</th>}
              <th>Role</th>
              <th>Contact</th>
              <th>Languages</th>
              <th>License / Rating</th>
              <th>Next assignment (nirä gitmeli)</th>
            </tr>
          </thead>
          <tbody>
            {staff.map((u) => {
              const next = u.driverTrips[0] ?? u.guideTrips[0];
              return (
                <tr key={u.id}>
                  <td>{u.fullName}</td>
                  {user.role === "SUPER_ADMIN" && <td>{u.company?.name}</td>}
                  <td>
                    <StatusBadge value={u.role} />
                  </td>
                  <td>
                    {u.email}
                    {u.phone ? <div className="subtitle">{u.phone}</div> : null}
                  </td>
                  <td>{u.languages}</td>
                  <td>
                    {u.driverProfile
                      ? `${u.driverProfile.licenseNo} (${u.driverProfile.licenseClasses}) · ★${u.driverProfile.rating}`
                      : u.guideProfile
                        ? `${u.guideProfile.guideLicenseNo ?? "—"} · ★${u.guideProfile.rating}`
                        : "—"}
                  </td>
                  <td>
                    {next ? (
                      <>
                        {next.booking.program.name}
                        {next.booking.pickupDistrict ? ` — ${next.booking.pickupDistrict.name}` : ""}
                        <div className="subtitle">{formatDateTime(next.plannedStart)}</div>
                      </>
                    ) : (
                      <span className="subtitle">Free</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {user.role === "ADMIN" && (
        <div className="card">
          <h2>Add staff member</h2>
          <form action={createStaff} className="grid">
            <label className="field">
              Full name
              <input name="fullName" required />
            </label>
            <label className="field">
              Role
              <select name="role">
                {STAFF_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {labelize(r)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Email
              <input name="email" type="email" required />
            </label>
            <label className="field">
              Password
              <input name="password" type="text" placeholder="changeme123" />
            </label>
            <label className="field">
              Phone
              <input name="phone" />
            </label>
            <label className="field">
              Languages (csv)
              <input name="languages" defaultValue="en" placeholder="en,ru,tk" />
            </label>
            <label className="field">
              License no. (drivers)
              <input name="licenseNo" />
            </label>
            <label className="field">
              License classes (drivers)
              <input name="licenseClasses" placeholder="LIGHT or LIGHT,HEAVY_BUS" />
            </label>
            <button>Add staff</button>
          </form>
        </div>
      )}
    </>
  );
}
