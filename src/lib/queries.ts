import { prisma } from "./db";
import { moduleByKey, type ModuleDef } from "./modules";

export function dbFor(mod: ModuleDef) {
  return (prisma as any)[mod.model];
}

export async function listRecords(mod: ModuleDef, tenantId: number, q: string, showDeleted: boolean, statusFilter: string) {
  const where: Record<string, any> = {};
  if (!mod.global) where.tenantId = tenantId;
  where.deletedAt = showDeleted ? { not: null } : null;
  if (mod.key === "audit") delete where.deletedAt;
  if (statusFilter && mod.fields.some((f) => f.key === "status")) where.status = statusFilter;
  if (q) {
    const textFields = mod.fields.filter((f) => f.type === "text" || f.type === "textarea");
    if (textFields.length) where.OR = textFields.map((f) => ({ [f.key]: { contains: q } }));
  }
  return dbFor(mod).findMany({ where, orderBy: { id: "desc" }, take: 200 });
}

// Load label options for every FK field of a module: { fieldKey: Map<id, label> }
export async function fkOptions(mod: ModuleDef, tenantId: number) {
  const out: Record<string, { id: number; label: string }[]> = {};
  for (const f of mod.fields) {
    if (f.type !== "fk" || !f.ref) continue;
    const refMod = moduleByKey(f.ref);
    if (!refMod) continue;
    const where: Record<string, any> = { deletedAt: null };
    if (!refMod.global) where.tenantId = tenantId;
    const rows = await dbFor(refMod).findMany({ where, orderBy: { id: "asc" }, take: 500 });
    out[f.key] = rows.map((r: any) => ({
      id: r.id,
      label: String(r[refMod.labelField] === undefined || refMod.labelField === "id" ? `#${r.id}` : r[refMod.labelField]),
    }));
  }
  return out;
}
