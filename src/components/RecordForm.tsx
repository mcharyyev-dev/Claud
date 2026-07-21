import { moduleByKey } from "@/lib/modules";
import { saveRecord } from "@/lib/actions";

export default function RecordForm({
  moduleKey,
  record,
  fks,
}: {
  moduleKey: string;
  record: Record<string, any> | null;
  fks: Record<string, { id: number; label: string }[]>;
}) {
  const mod = moduleByKey(moduleKey)!;
  const action = saveRecord.bind(null, moduleKey, record?.id ?? null);

  const dateVal = (v: any) => (v ? new Date(v).toISOString().slice(0, 10) : "");

  return (
    <form action={action} className="card form-grid">
      {mod.fields.map((f) => {
        const v = record?.[f.key];
        return (
          <label key={f.key} className={f.type === "textarea" ? "field-full" : undefined}>
            <span className="field-label">{f.label}{f.required ? " *" : ""}</span>
            {f.type === "textarea" ? (
              <textarea name={f.key} defaultValue={v ?? ""} rows={3} />
            ) : f.type === "select" ? (
              <select name={f.key} defaultValue={v ?? f.options?.[0]}>
                {f.options?.map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            ) : f.type === "fk" ? (
              <select name={f.key} defaultValue={v ?? ""}>
                <option value="">—</option>
                {(fks[f.key] ?? []).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>
            ) : f.type === "bool" ? (
              <input type="checkbox" name={f.key} defaultChecked={!!v} />
            ) : f.type === "date" ? (
              <input type="date" name={f.key} defaultValue={dateVal(v)} required={f.required} />
            ) : (
              <input
                type={f.type === "number" || f.type === "float" ? "number" : "text"}
                step={f.type === "float" ? "0.01" : undefined}
                name={f.key}
                defaultValue={v ?? ""}
                required={f.required}
              />
            )}
          </label>
        );
      })}
      <div className="field-full" style={{ display: "flex", gap: 8 }}>
        <button className="btn btn-primary" type="submit">{record ? "Save changes" : "Create"}</button>
        <a className="btn btn-ghost" href={`/m/${mod.key}`}>Cancel</a>
      </div>
    </form>
  );
}
