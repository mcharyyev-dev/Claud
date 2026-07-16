import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser, tenantWhere } from "@/lib/auth";
import { addContractRate, createContract } from "@/lib/actions";
import { formatDate, formatMoney } from "@/lib/format";
import { StatusBadge } from "@/components/StatusBadge";

export const dynamic = "force-dynamic";

export default async function ContractsPage() {
  const user = await requireUser();
  if (!["ADMIN", "ACCOUNTANT", "SUPER_ADMIN"].includes(user.role)) redirect("/");

  const [contracts, programs, types] = await Promise.all([
    prisma.contract.findMany({
      where: tenantWhere(user),
      include: {
        company: true,
        rates: { include: { program: true, vehicleType: true } },
        _count: { select: { bookings: true } },
      },
      orderBy: [{ partyType: "asc" }, { partyName: "asc" }],
    }),
    user.companyId
      ? prisma.program.findMany({ where: { companyId: user.companyId }, orderBy: { name: "asc" } })
      : Promise.resolve([]),
    prisma.vehicleType.findMany({ orderBy: { paxCapacity: "asc" } }),
  ]);

  const canManage = ["ADMIN", "ACCOUNTANT"].includes(user.role);

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Contracts</h1>
          <p className="subtitle">Supplier &amp; customer agreements, custom rates, UAE VAT</p>
        </div>
      </div>

      {contracts.map((c) => (
        <div className="card" key={c.id}>
          <div className="page-header" style={{ marginBottom: 8 }}>
            <div>
              <h2 style={{ marginBottom: 2 }}>{c.partyName}</h2>
              <p className="subtitle">
                {user.role === "SUPER_ADMIN" ? `${c.company.name} · ` : ""}
                {formatDate(c.startsOn)} → {formatDate(c.endsOn)} · VAT {c.vatRate}% ·{" "}
                {c._count.bookings} bookings
                {c.partyTrn ? ` · TRN ${c.partyTrn}` : ""}
              </p>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <StatusBadge value={c.partyType} />
              <StatusBadge value={c.status} />
            </div>
          </div>
          {c.rates.length > 0 && (
            <table>
              <thead>
                <tr>
                  <th>Program</th>
                  <th>Vehicle type</th>
                  <th>Rate (net)</th>
                  <th>Basis</th>
                  <th>With VAT</th>
                </tr>
              </thead>
              <tbody>
                {c.rates.map((r) => (
                  <tr key={r.id}>
                    <td>{r.program.name}</td>
                    <td>{r.vehicleType.name}</td>
                    <td>{formatMoney(r.rate)}</td>
                    <td>{r.rateBasis}</td>
                    <td>{formatMoney(r.rate * (1 + c.vatRate / 100))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {canManage && (
            <form action={addContractRate} className="inline" style={{ marginTop: 12 }}>
              <input type="hidden" name="contractId" value={c.id} />
              <label className="field">
                Program
                <select name="programId" required>
                  {programs.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Vehicle type
                <select name="vehicleTypeId" required>
                  {types.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Rate (AED net)
                <input name="rate" type="number" min={0} step="0.01" required />
              </label>
              <button className="secondary">Add rate</button>
            </form>
          )}
        </div>
      ))}

      {canManage && (
        <div className="card">
          <h2>New contract</h2>
          <form action={createContract} className="grid">
            <label className="field">
              Party type
              <select name="partyType">
                <option value="CUSTOMER">Customer</option>
                <option value="SUPPLIER">Supplier</option>
              </select>
            </label>
            <label className="field">
              Party name
              <input name="partyName" required />
            </label>
            <label className="field">
              Party TRN
              <input name="partyTrn" />
            </label>
            <label className="field">
              Contact email
              <input name="contactEmail" type="email" />
            </label>
            <label className="field">
              Starts on
              <input name="startsOn" type="date" required />
            </label>
            <label className="field">
              Ends on
              <input name="endsOn" type="date" required />
            </label>
            <label className="field">
              VAT % (UAE default 5)
              <input name="vatRate" type="number" min={0} step="0.5" defaultValue={5} />
            </label>
            <button>Create contract</button>
          </form>
        </div>
      )}
    </>
  );
}
