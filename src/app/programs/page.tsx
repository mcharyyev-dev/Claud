import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser, tenantWhere } from "@/lib/auth";
import { createProgram } from "@/lib/actions";
import { formatMoney } from "@/lib/format";
import { StatusBadge } from "@/components/StatusBadge";
import { PROGRAM_TYPES, labelize } from "@/lib/constants";

export const dynamic = "force-dynamic";

export default async function ProgramsPage() {
  const user = await requireUser();
  if (!["ADMIN", "OPERATION", "SUPER_ADMIN"].includes(user.role)) redirect("/");

  const [programs, types] = await Promise.all([
    prisma.program.findMany({
      where: tenantWhere(user),
      include: {
        company: true,
        defaultVehicleType: true,
        stops: { orderBy: { seq: "asc" } },
        _count: { select: { bookings: true } },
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
          <h1>Programs</h1>
          <p className="subtitle">Tour packages, transfers and itineraries</p>
        </div>
      </div>

      {programs.map((p) => (
        <div className="card" key={p.id}>
          <div className="page-header" style={{ marginBottom: 8 }}>
            <div>
              <h2 style={{ marginBottom: 2 }}>{p.name}</h2>
              <p className="subtitle">
                {user.role === "SUPER_ADMIN" ? `${p.company.name} · ` : ""}
                {p.durationMinutes} min · base {formatMoney(p.basePrice)} ·{" "}
                {p.defaultVehicleType?.name ?? "any vehicle"}
                {p.requiresGuide ? " · guide required" : ""}
              </p>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <StatusBadge value={p.type} />
              <span className="badge badge-slate">{p._count.bookings} bookings</span>
            </div>
          </div>
          {p.stops.length > 0 && (
            <ul className="timeline">
              {p.stops.map((s) => (
                <li key={s.id}>
                  <div className="when">+{s.offsetMinutes} min</div>
                  {s.title}
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}

      {canManage && (
        <div className="card">
          <h2>New program</h2>
          <form action={createProgram} className="grid">
            <label className="field">
              Name
              <input name="name" required placeholder="Old Dubai Walking Tour" />
            </label>
            <label className="field">
              Type
              <select name="type">
                {PROGRAM_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {labelize(t)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Duration (minutes)
              <input name="durationMinutes" type="number" min={15} defaultValue={240} />
            </label>
            <label className="field">
              Base price (AED net)
              <input name="basePrice" type="number" min={0} step="0.01" defaultValue={0} />
            </label>
            <label className="field">
              Default vehicle type
              <select name="defaultVehicleTypeId" defaultValue="">
                <option value="">—</option>
                {types.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field" style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <input name="requiresGuide" type="checkbox" style={{ width: "auto" }} />
              Requires tour guide
            </label>
            <label className="field field-full">
              Description
              <textarea name="description" rows={2} />
            </label>
            <button>Create program</button>
          </form>
        </div>
      )}
    </>
  );
}
