import { NextRequest, NextResponse } from "next/server";
import { moduleByKey } from "@/lib/modules";
import { currentTenantId } from "@/lib/actions";
import { dbFor } from "@/lib/queries";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

const esc = (v: unknown): string => {
  if (v === null || v === undefined) return "";
  const s = v instanceof Date ? v.toISOString().slice(0, 10) : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export async function GET(req: NextRequest, { params }: { params: Promise<{ module: string }> }) {
  const { module: key } = await params;
  const mod = moduleByKey(key);
  if (!mod) return new NextResponse("Unknown module", { status: 404 });
  const tenantId = await currentTenantId();
  const isTemplate = req.nextUrl.searchParams.get("template") === "1";

  const headerRow = mod.fields.map((f) => f.key).join(",");
  let body = headerRow + "\n";
  if (!isTemplate) {
    const where: Record<string, any> = {};
    if (!mod.global) where.tenantId = tenantId;
    if (mod.key !== "audit") where.deletedAt = null;
    const rows = await dbFor(mod).findMany({ where, orderBy: { id: "asc" } });
    for (const row of rows) {
      body += mod.fields.map((f) => esc((row as any)[f.key])).join(",") + "\n";
    }
    await prisma.auditLog.create({
      data: { tenantId, module: mod.key, action: "EXPORT", detail: `Exported ${rows.length} rows`, userName: "admin" },
    });
  }
  return new NextResponse(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${mod.key}${isTemplate ? "-template" : ""}.csv"`,
    },
  });
}
