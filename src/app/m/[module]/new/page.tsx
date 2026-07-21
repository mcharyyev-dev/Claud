import { notFound } from "next/navigation";
import { moduleByKey } from "@/lib/modules";
import { currentTenantId } from "@/lib/actions";
import { fkOptions } from "@/lib/queries";
import RecordForm from "@/components/RecordForm";

export const dynamic = "force-dynamic";

export default async function NewRecord({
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
  const fks = await fkOptions(mod, await currentTenantId());
  return (
    <div>
      <div className="page-header">
        <h1>New {mod.label.replace(/s$/, "")}</h1>
      </div>
      {sp.error && <div className="alert alert-error">{sp.error}</div>}
      <RecordForm moduleKey={mod.key} record={null} fks={fks} />
    </div>
  );
}
