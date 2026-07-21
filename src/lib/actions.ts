"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { prisma } from "./db";
import { moduleByKey, type ModuleDef } from "./modules";

export async function currentTenantId(): Promise<number> {
  const jar = await cookies();
  const raw = jar.get("tenantId")?.value;
  const id = raw ? parseInt(raw, 10) : NaN;
  if (!Number.isNaN(id)) return id;
  const first = await prisma.company.findFirst({ where: { deletedAt: null } });
  return first?.id ?? 1;
}

export async function setTenant(formData: FormData) {
  const jar = await cookies();
  jar.set("tenantId", String(formData.get("tenantId") ?? "1"), { path: "/" });
  revalidatePath("/", "layout");
  redirect("/");
}

function db(mod: ModuleDef) {
  return (prisma as any)[mod.model];
}

async function audit(mod: string, action: string, recordId: number | null, detail: string, tenantId: number) {
  await prisma.auditLog.create({ data: { tenantId, module: mod, action, recordId, detail, userName: "admin" } });
}

function parseValue(type: string, raw: FormDataEntryValue | null): any {
  const s = typeof raw === "string" ? raw.trim() : "";
  switch (type) {
    case "number": return s === "" ? null : parseInt(s, 10);
    case "float": return s === "" ? null : parseFloat(s);
    case "fk": return s === "" ? null : parseInt(s, 10);
    case "date": return s === "" ? null : new Date(s);
    case "bool": return raw != null; // checkbox present = true
    default: return s === "" ? null : s;
  }
}

function buildData(mod: ModuleDef, formData: FormData, forCreate: boolean) {
  const data: Record<string, any> = {};
  const errors: string[] = [];
  for (const f of mod.fields) {
    const v = parseValue(f.type, formData.get(f.key));
    if (f.required && (v === null || v === undefined)) {
      errors.push(`${f.label} is required`);
      continue;
    }
    if (v === null && forCreate) continue; // let schema defaults apply
    data[f.key] = v;
  }
  return { data, errors };
}

export async function saveRecord(moduleKey: string, id: number | null, formData: FormData) {
  const mod = moduleByKey(moduleKey);
  if (!mod || mod.readOnly) throw new Error("Unknown or read-only module");
  const tenantId = await currentTenantId();
  const { data, errors } = buildData(mod, formData, id === null);
  if (errors.length) redirect(`/m/${moduleKey}${id ? `/${id}` : "/new"}?error=${encodeURIComponent(errors.join("; "))}`);

  // Spec rule: a Region requires an existing parent City.
  if (mod.key === "regions" && !data.cityId) {
    redirect(`/m/regions${id ? `/${id}` : "/new"}?error=${encodeURIComponent("Select an existing City first")}`);
  }

  if (id === null) {
    if (!mod.global) data.tenantId = tenantId;
    const rec = await db(mod).create({ data });
    await audit(mod.key, "CREATE", rec.id, `Created ${mod.label} #${rec.id}`, tenantId);
  } else {
    await db(mod).update({ where: { id }, data });
    await audit(mod.key, "UPDATE", id, `Updated ${mod.label} #${id}`, tenantId);
  }
  revalidatePath(`/m/${moduleKey}`);
  redirect(`/m/${moduleKey}`);
}

export async function softDeleteRecord(moduleKey: string, id: number) {
  const mod = moduleByKey(moduleKey);
  if (!mod || mod.readOnly) throw new Error("Unknown or read-only module");
  const tenantId = await currentTenantId();

  // Spec rule: a City with Regions/Vehicles/Drivers/Programs referencing it cannot be deleted.
  if (mod.key === "cities") {
    const [regions, vehicles, drivers, programs] = await Promise.all([
      prisma.region.count({ where: { cityId: id, deletedAt: null } }),
      prisma.vehicle.count({ where: { baseCityId: id, deletedAt: null } }),
      prisma.driver.count({ where: { baseCityId: id, deletedAt: null } }),
      prisma.program.count({ where: { deletedAt: null, OR: [{ originCityId: id }, { destCityId: id }] } }),
    ]);
    if (regions + vehicles + drivers + programs > 0) {
      redirect(`/m/cities?error=${encodeURIComponent("City is referenced by regions, vehicles, drivers or programs — deactivate it instead")}`);
    }
  }

  await db(mod).update({ where: { id }, data: { deletedAt: new Date() } });
  await audit(mod.key, "DELETE", id, `Soft-deleted ${mod.label} #${id}`, tenantId);
  revalidatePath(`/m/${moduleKey}`);
  redirect(`/m/${moduleKey}`);
}

export async function restoreRecord(moduleKey: string, id: number) {
  const mod = moduleByKey(moduleKey);
  if (!mod) throw new Error("Unknown module");
  const tenantId = await currentTenantId();
  await db(mod).update({ where: { id }, data: { deletedAt: null } });
  await audit(mod.key, "RESTORE", id, `Restored ${mod.label} #${id}`, tenantId);
  revalidatePath(`/m/${moduleKey}`);
  redirect(`/m/${moduleKey}?deleted=1`);
}

// ---------- CSV import ----------

export async function importCsv(moduleKey: string, formData: FormData) {
  const mod = moduleByKey(moduleKey);
  if (!mod || mod.readOnly) throw new Error("Unknown or read-only module");
  const tenantId = await currentTenantId();
  const file = formData.get("file") as File | null;
  if (!file) redirect(`/m/${moduleKey}/import?error=No+file`);
  const text = await file!.text();
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== "");
  if (lines.length < 2) redirect(`/m/${moduleKey}/import?error=Empty+file`);

  const parseLine = (line: string): string[] => {
    const out: string[] = [];
    let cur = "", inQ = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (inQ) {
        if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
        else if (c === '"') inQ = false;
        else cur += c;
      } else if (c === '"') inQ = true;
      else if (c === ",") { out.push(cur); cur = ""; }
      else cur += c;
    }
    out.push(cur);
    return out;
  };

  const headers = parseLine(lines[0]).map((h) => h.trim());
  const fieldByKey = new Map(mod.fields.map((f) => [f.key, f]));
  let ok = 0;
  const rowErrors: string[] = [];
  for (let r = 1; r < lines.length; r++) {
    const cells = parseLine(lines[r]);
    const data: Record<string, any> = mod.global ? {} : { tenantId };
    let rowError = "";
    for (let c = 0; c < headers.length; c++) {
      const f = fieldByKey.get(headers[c]);
      if (!f) continue;
      const raw = (cells[c] ?? "").trim();
      const v = f.type === "bool" ? ["1", "true", "yes"].includes(raw.toLowerCase()) : parseValue(f.type, raw);
      if (f.required && (v === null || v === undefined || v === "")) { rowError = `${f.label} is required`; break; }
      if (v !== null && v !== undefined) data[f.key] = v;
    }
    if (!rowError) {
      try { await db(mod).create({ data }); ok++; }
      catch (e: any) { rowError = e.message?.split("\n").pop() ?? "DB error"; }
    }
    if (rowError) rowErrors.push(`Row ${r + 1}: ${rowError}`);
  }
  await audit(mod.key, "IMPORT", null, `Imported ${ok} rows, ${rowErrors.length} errors`, tenantId);
  revalidatePath(`/m/${moduleKey}`);
  const msg = `Imported ${ok} rows.` + (rowErrors.length ? ` Errors: ${rowErrors.slice(0, 5).join(" | ")}` : "");
  redirect(`/m/${moduleKey}?notice=${encodeURIComponent(msg)}`);
}

// ---------- Dispatch engine ----------

const idList = (s: string | null | undefined): number[] =>
  (s ?? "").split(",").map((x) => parseInt(x.trim(), 10)).filter((n) => !Number.isNaN(n));

export interface DispatchCheck { ok: boolean; reasons: string[] }

export async function checkAssignment(opId: number, driverId: number | null, vehicleId: number | null, guideId: number | null): Promise<DispatchCheck> {
  const op = await prisma.operation.findUnique({ where: { id: opId }, include: { program: true } });
  if (!op) return { ok: false, reasons: ["Operation not found"] };
  const reasons: string[] = [];
  const day = new Date(op.scheduledAt); day.setHours(0, 0, 0, 0);
  const dayEnd = new Date(day); dayEnd.setDate(dayEnd.getDate() + 1);
  const reqType = op.reqTypeId;
  const destCity = op.destCityId ?? op.program?.destCityId ?? null;

  if (vehicleId) {
    const v = await prisma.vehicle.findUnique({ where: { id: vehicleId } });
    if (!v) reasons.push("Vehicle not found");
    else {
      if (v.status !== "ACTIVE") reasons.push(`Vehicle ${v.plateNumber} is ${v.status}, not eligible for dispatch`);
      if (reqType && v.vehicleTypeId !== reqType) reasons.push(`Vehicle ${v.plateNumber} is not of the required vehicle type`);
      if (v.registrationExp && v.registrationExp < day) reasons.push(`Vehicle ${v.plateNumber} registration expired`);
      if (v.insuranceExp && v.insuranceExp < day) reasons.push(`Vehicle ${v.plateNumber} insurance expired`);
      const overdue = await prisma.maintenance.count({ where: { vehicleId, status: { in: ["DUE", "OVERDUE"] }, deletedAt: null } });
      if (overdue) reasons.push(`Vehicle ${v.plateNumber} has due/overdue maintenance`);
      const clash = await prisma.operation.count({
        where: { id: { not: opId }, vehicleId, deletedAt: null, scheduledAt: { gte: day, lt: dayEnd }, status: { in: ["SCHEDULED", "CONFIRMED", "IN_PROGRESS"] } },
      });
      if (clash) reasons.push(`Vehicle ${v.plateNumber} already booked that day`);
    }
  }

  if (driverId) {
    const d = await prisma.driver.findUnique({ where: { id: driverId } });
    if (!d) reasons.push("Driver not found");
    else {
      if (d.status !== "ACTIVE") reasons.push(`Driver ${d.fullName} is ${d.status}`);
      if (d.licenseExp && d.licenseExp < day) reasons.push(`Driver ${d.fullName} has an expired license`);
      if (reqType && !idList(d.eligibleTypeIds).includes(reqType)) reasons.push(`Driver ${d.fullName} is not eligible for the required vehicle type`);
      if (destCity && !idList(d.eligibleCityIds).includes(destCity)) reasons.push(`Driver ${d.fullName} is not authorized for the destination city`);
      const off = await prisma.offDay.count({ where: { driverId, status: "APPROVED", deletedAt: null, startDate: { lt: dayEnd }, endDate: { gte: day } } });
      if (off) reasons.push(`Driver ${d.fullName} has an approved off-day on that date`);
      const clash = await prisma.operation.count({
        where: { id: { not: opId }, driverId, deletedAt: null, scheduledAt: { gte: day, lt: dayEnd }, status: { in: ["SCHEDULED", "CONFIRMED", "IN_PROGRESS"] } },
      });
      if (clash) reasons.push(`Driver ${d.fullName} already has an assignment that day`);
    }
  }

  if (guideId) {
    const g = await prisma.guide.findUnique({ where: { id: guideId } });
    if (!g) reasons.push("Guide not found");
    else {
      if (g.status !== "ACTIVE") reasons.push(`Guide ${g.fullName} is ${g.status}`);
      if (g.licenseExp && g.licenseExp < day) reasons.push(`Guide ${g.fullName} has an expired license`);
      if (destCity && !idList(g.eligibleCityIds).includes(destCity)) reasons.push(`Guide ${g.fullName} is not authorized for the destination city`);
      const off = await prisma.offDay.count({ where: { guideId, status: "APPROVED", deletedAt: null, startDate: { lt: dayEnd }, endDate: { gte: day } } });
      if (off) reasons.push(`Guide ${g.fullName} has an approved off-day on that date`);
    }
  }

  return { ok: reasons.length === 0, reasons };
}

export async function assignOperation(formData: FormData) {
  const opId = parseInt(String(formData.get("opId")), 10);
  const driverId = formData.get("driverId") ? parseInt(String(formData.get("driverId")), 10) : null;
  const vehicleId = formData.get("vehicleId") ? parseInt(String(formData.get("vehicleId")), 10) : null;
  const guideId = formData.get("guideId") ? parseInt(String(formData.get("guideId")), 10) : null;
  const tenantId = await currentTenantId();
  const check = await checkAssignment(opId, driverId, vehicleId, guideId);
  if (!check.ok) redirect(`/dispatch?error=${encodeURIComponent(check.reasons.join("; "))}`);
  await prisma.operation.update({
    where: { id: opId },
    data: { driverId, vehicleId, guideId, status: "SCHEDULED" },
  });
  await audit("operations", "DISPATCH", opId, `Assigned driver #${driverId ?? "-"}, vehicle #${vehicleId ?? "-"}, guide #${guideId ?? "-"}`, tenantId);
  revalidatePath("/dispatch");
  redirect(`/dispatch?notice=${encodeURIComponent(`Operation #${opId} assigned`)}`);
}

// Auto-assignment: eligible + available, then load-balance (fewest trips assigned).
export async function autoAssignOperation(formData: FormData) {
  const opId = parseInt(String(formData.get("opId")), 10);
  const tenantId = await currentTenantId();
  const op = await prisma.operation.findUnique({ where: { id: opId }, include: { program: true } });
  if (!op) redirect("/dispatch?error=Operation+not+found");

  const drivers = await prisma.driver.findMany({ where: { tenantId, status: "ACTIVE", deletedAt: null } });
  const vehicles = await prisma.vehicle.findMany({ where: { tenantId, status: "ACTIVE", deletedAt: null } });
  const needsGuide = op!.program?.guideRequired ?? false;
  const guides = needsGuide ? await prisma.guide.findMany({ where: { tenantId, status: "ACTIVE", deletedAt: null } }) : [];

  const load = async (field: "driverId" | "vehicleId", id: number) =>
    prisma.operation.count({ where: { [field]: id, deletedAt: null, status: { in: ["SCHEDULED", "CONFIRMED", "IN_PROGRESS"] } } as any });

  let best: { driverId: number; vehicleId: number; guideId: number | null } | null = null;
  let bestScore = Infinity;
  for (const v of vehicles) {
    for (const d of drivers) {
      const check = await checkAssignment(opId, d.id, v.id, null);
      if (!check.ok) continue;
      const score = (await load("driverId", d.id)) + (await load("vehicleId", v.id));
      if (score < bestScore) { bestScore = score; best = { driverId: d.id, vehicleId: v.id, guideId: null }; }
    }
  }
  if (best && needsGuide) {
    for (const g of guides) {
      const check = await checkAssignment(opId, null, null, g.id);
      if (check.ok) { best.guideId = g.id; break; }
    }
    if (best.guideId === null) best = null;
  }
  if (!best) {
    redirect(`/dispatch?error=${encodeURIComponent(`No eligible & available driver/vehicle${needsGuide ? "/guide" : ""} found for operation #${opId} — needs manual assignment`)}`);
  }
  await prisma.operation.update({ where: { id: opId }, data: { ...best!, status: "SCHEDULED" } });
  await audit("operations", "DISPATCH", opId, `Auto-assigned driver #${best!.driverId}, vehicle #${best!.vehicleId}${best!.guideId ? `, guide #${best!.guideId}` : ""}`, tenantId);
  revalidatePath("/dispatch");
  redirect(`/dispatch?notice=${encodeURIComponent(`Operation #${opId} auto-assigned`)}`);
}

// ---------- Contract price lookup ----------

export async function lookupPrice(customerId: number, programId: number, vehicleTypeId: number | null, date: Date) {
  if (vehicleTypeId) {
    const item = await prisma.contractItem.findFirst({
      where: {
        programId, vehicleTypeId, deletedAt: null,
        contract: {
          customerId, status: "ACTIVE", deletedAt: null,
          OR: [{ startDate: null }, { startDate: { lte: date } }],
          AND: [{ OR: [{ endDate: null }, { endDate: { gte: date } }] }],
        },
      },
    });
    if (item) return { price: item.price, source: "CONTRACT" };
    const std = await prisma.programPrice.findFirst({ where: { programId, vehicleTypeId, deletedAt: null } });
    if (std) return { price: std.price, source: "STANDARD" };
  }
  return { price: 0, source: "MANUAL" };
}

export async function applyContractPrice(formData: FormData) {
  const opId = parseInt(String(formData.get("opId")), 10);
  const op = await prisma.operation.findUnique({ where: { id: opId } });
  if (!op || !op.customerId || !op.programId) redirect(`/dispatch?error=Operation+missing+customer+or+program`);
  const { price, source } = await lookupPrice(op!.customerId!, op!.programId!, op!.reqTypeId, op!.scheduledAt);
  await prisma.operation.update({ where: { id: opId }, data: { price, priceSource: source } });
  revalidatePath("/dispatch");
  redirect(`/dispatch?notice=${encodeURIComponent(`Price for #${opId}: ${price} (${source.toLowerCase()}${source === "MANUAL" ? " — manual confirmation required" : ""})`)}`);
}

// ---------- Invoice generation ----------

export async function generateInvoices() {
  const tenantId = await currentTenantId();
  const ops = await prisma.operation.findMany({
    where: { tenantId, status: "COMPLETED", payStatus: "UNPAID", customerId: { not: null }, deletedAt: null },
    include: { program: true },
  });
  const byCustomer = new Map<number, typeof ops>();
  for (const op of ops) {
    const list = byCustomer.get(op.customerId!) ?? [];
    list.push(op);
    byCustomer.set(op.customerId!, list);
  }
  let created = 0;
  for (const [customerId, list] of byCustomer) {
    const subtotal = list.reduce((s, o) => s + o.price, 0);
    const taxPct = 5;
    const total = subtotal * (1 + taxPct / 100);
    const due = new Date(); due.setDate(due.getDate() + 30);
    const inv = await prisma.invoice.create({
      data: {
        tenantId, customerId, invoiceDate: new Date(), dueDate: due,
        subtotal, taxPct, total, status: "DRAFT",
        items: {
          create: list.map((o) => ({
            tenantId,
            description: `${o.program?.name ?? "Trip"} — ${o.scheduledAt.toISOString().slice(0, 10)}`,
            qty: 1, unitPrice: o.price, total: o.price, operationId: o.id,
          })),
        },
      },
    });
    await prisma.operation.updateMany({ where: { id: { in: list.map((o) => o.id) } }, data: { payStatus: "INVOICED", invoiceId: inv.id } });
    await audit("invoices", "CREATE", inv.id, `Auto-generated invoice from ${list.length} completed operations`, tenantId);
    created++;
  }
  revalidatePath("/m/invoices");
  redirect(`/m/invoices?notice=${encodeURIComponent(created ? `Generated ${created} draft invoice(s) from completed unbilled operations` : "No completed unbilled operations to invoice")}`);
}
