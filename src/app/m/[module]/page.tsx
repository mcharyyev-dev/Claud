import Link from "next/link";
import { notFound } from "next/navigation";
import { moduleByKey } from "@/lib/modules";
import { currentTenantId, softDeleteRecord, restoreRecord, generateInvoices } from "@/lib/actions";
import { listRecords, fkOptions } from "@/lib/queries";
import { formatDate } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function ModuleList({
  params,
  searchParams,
}: {
  params: Promise<{ module: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { module: key } = await params;
  const sp = await searchParams;
  const mod = moduleByKey(key);
  if (!mod) notFound();

  const tenantId = await currentTenantId();
  const q = sp.q ?? "";
  const showDeleted = sp.deleted === "1";
  const statusFilter = sp.status ?? "";
  const rows = await listRecords(mod, tenantId, q, showDeleted, statusFilter);
  const fks = await fkOptions(mod, tenantId);
  const listFields = mod.fields.filter((f) => f.list);
  const statusField = mod.fields.find((f) => f.key === "status");

  const cell = (row: any, f: (typeof mod.fields)[number]) => {
    const v = row[f.key];
    if (v === null || v === undefined || v === "") return "—";
    if (f.type === "date") return formatDate(new Date(v));
    if (f.type === "bool") return v ? "Yes" : "No";
    if (f.type === "fk") return fks[f.key]?.find((o) => o.id === v)?.label ?? `#${v}`;
    if (f.type === "float") return typeof v === "number" ? v.toLocaleString() : String(v);
    return String(v);
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>{mod.label}</h1>
          <p className="subtitle">{rows.length} record{rows.length === 1 ? "" : "s"}{showDeleted ? " (deleted)" : ""}</p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {mod.key === "invoices" && (
            <form action={generateInvoices}>
              <button className="btn btn-secondary">Generate from completed ops</button>
            </form>
          )}
          {!mod.readOnly && (
            <>
              <a className="btn btn-secondary" href={`/api/export/${mod.key}`}>Export CSV</a>
              <Link className="btn btn-secondary" href={`/m/${mod.key}/import`}>Import CSV</Link>
              <Link className="btn btn-primary" href={`/m/${mod.key}/new`}>+ New</Link>
            </>
          )}
          {mod.readOnly && <a className="btn btn-secondary" href={`/api/export/${mod.key}`}>Export CSV</a>}
        </div>
      </div>

      {sp.error && <div className="alert alert-error">{sp.error}</div>}
      {sp.notice && <div className="alert alert-notice">{sp.notice}</div>}

      <form className="filters" method="get">
        <input type="text" name="q" placeholder="Search…" defaultValue={q} />
        {statusField && (
          <select name="status" defaultValue={statusFilter}>
            <option value="">All statuses</option>
            {statusField.options?.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        )}
        <button className="btn btn-secondary" type="submit">Filter</button>
        {!mod.readOnly && (
          <Link href={`/m/${mod.key}${showDeleted ? "" : "?deleted=1"}`} className="btn btn-ghost">
            {showDeleted ? "Show active" : "Show deleted"}
          </Link>
        )}
      </form>

      <div className="card">
        <table className="table">
          <thead>
            <tr>
              <th>ID</th>
              {listFields.map((f) => <th key={f.key}>{f.label}</th>)}
              {!mod.readOnly && <th></th>}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr><td colSpan={listFields.length + 2} className="empty">No records</td></tr>
            )}
            {rows.map((row: any) => (
              <tr key={row.id}>
                <td>#{row.id}</td>
                {listFields.map((f) => (
                  <td key={f.key}>
                    {f.key === "status" ? <span className={`badge badge-${badgeColor(String(row.status))}`}>{cell(row, f)}</span> : cell(row, f)}
                  </td>
                ))}
                {!mod.readOnly && (
                  <td style={{ whiteSpace: "nowrap", textAlign: "right" }}>
                    {!showDeleted && <Link href={`/m/${mod.key}/${row.id}`}>Edit</Link>}
                    {" "}
                    <form style={{ display: "inline" }} action={(showDeleted ? restoreRecord : softDeleteRecord).bind(null, mod.key, row.id)}>
                      <button className="link-btn">{showDeleted ? "Restore" : "Delete"}</button>
                    </form>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function badgeColor(status: string): string {
  if (["ACTIVE", "COMPLETED", "PAID", "APPROVED"].includes(status)) return "green";
  if (["SUSPENDED", "OVERDUE", "REJECTED", "CANCELLED", "TERMINATED", "EXPIRED", "LOCKED", "OUT_OF_SERVICE"].includes(status)) return "red";
  if (["TRIAL", "DRAFT", "PENDING", "REQUESTED", "UPCOMING", "DUE", "MAINTENANCE", "ON_LEAVE", "PARTIAL", "SENT", "INVOICED"].includes(status)) return "amber";
  return "slate";
}
