import { notFound } from "next/navigation";
import { moduleByKey } from "@/lib/modules";
import { importCsv } from "@/lib/actions";

export const dynamic = "force-dynamic";

export default async function ImportPage({
  params,
  searchParams,
}: {
  params: Promise<{ module: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { module: key } = await params;
  const sp = await searchParams;
  const mod = moduleByKey(key);
  if (!mod || mod.readOnly) notFound();
  const action = importCsv.bind(null, mod.key);
  const headers = mod.fields.map((f) => f.key).join(",");
  return (
    <div>
      <div className="page-header">
        <h1>Import — {mod.label}</h1>
        <a className="btn btn-secondary" href={`/api/export/${mod.key}?template=1`}>Download template</a>
      </div>
      {sp.error && <div className="alert alert-error">{sp.error}</div>}
      <div className="card">
        <p style={{ marginBottom: 10 }}>
          Upload a CSV whose header row uses these column keys (any subset, any order). Rows are validated
          one by one; failing rows are reported and skipped so the rest of the batch still imports.
        </p>
        <code style={{ display: "block", marginBottom: 16, wordBreak: "break-all" }}>{headers}</code>
        <form action={action} style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input type="file" name="file" accept=".csv,text/csv" required />
          <button className="btn btn-primary" type="submit">Import</button>
        </form>
      </div>
    </div>
  );
}
