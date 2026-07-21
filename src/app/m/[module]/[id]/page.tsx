import { notFound } from "next/navigation";
import { moduleByKey } from "@/lib/modules";
import { currentTenantId } from "@/lib/actions";
import { fkOptions, dbFor } from "@/lib/queries";
import RecordForm from "@/components/RecordForm";

export const dynamic = "force-dynamic";

export default async function EditRecord({
  params,
  searchParams,
}: {
  params: Promise<{ module: string; id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { module: key, id: idRaw } = await params;
  const sp = await searchParams;
  const mod = moduleByKey(key);
  if (!mod || mod.readOnly) notFound();
  const id = parseInt(idRaw, 10);
  const record = await dbFor(mod).findUnique({ where: { id } });
  if (!record) notFound();
  const fks = await fkOptions(mod, await currentTenantId());
  return (
    <div>
      <div className="page-header">
        <h1>{mod.label} #{id}</h1>
      </div>
      {sp.error && <div className="alert alert-error">{sp.error}</div>}
      <RecordForm moduleKey={mod.key} record={record} fks={fks} />
    </div>
  );
}
