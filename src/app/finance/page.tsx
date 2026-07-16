import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser, tenantWhere } from "@/lib/auth";
import { recordPayment } from "@/lib/actions";
import { formatDate, formatMoney } from "@/lib/format";
import { StatusBadge } from "@/components/StatusBadge";
import { PAYMENT_METHODS, labelize } from "@/lib/constants";

export const dynamic = "force-dynamic";

export default async function FinancePage() {
  const user = await requireUser();
  if (!["ADMIN", "ACCOUNTANT", "SUPER_ADMIN"].includes(user.role)) redirect("/");

  const invoices = await prisma.invoice.findMany({
    where: tenantWhere(user),
    include: {
      company: true,
      contract: true,
      lines: true,
      payments: { orderBy: { paidAt: "desc" } },
    },
    orderBy: { issuedOn: "desc" },
  });

  const receivable = invoices.filter((i) => i.direction === "RECEIVABLE");
  const payable = invoices.filter((i) => i.direction === "PAYABLE");
  const outstanding = (list: typeof invoices) =>
    list
      .filter((i) => ["ISSUED", "PARTIALLY_PAID"].includes(i.status))
      .reduce((s, i) => s + i.totalGross - i.payments.reduce((p, x) => p + x.amount, 0), 0);
  const vatOut = receivable.reduce((s, i) => s + i.vatAmount, 0);
  const vatIn = payable.reduce((s, i) => s + i.vatAmount, 0);

  const canManage = ["ADMIN", "ACCOUNTANT"].includes(user.role);

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Finance</h1>
          <p className="subtitle">Invoicing, supplier/customer payments and VAT</p>
        </div>
      </div>

      <div className="stat-grid">
        <div className="stat">
          <div className="stat-label">Receivable outstanding</div>
          <div className="stat-value">{formatMoney(outstanding(receivable))}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Payable outstanding</div>
          <div className="stat-value">{formatMoney(outstanding(payable))}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Output VAT (sales)</div>
          <div className="stat-value">{formatMoney(vatOut)}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Input VAT (purchases)</div>
          <div className="stat-value">{formatMoney(vatIn)}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Net VAT position</div>
          <div className="stat-value">{formatMoney(vatOut - vatIn)}</div>
        </div>
      </div>

      {invoices.map((inv) => {
        const paid = inv.payments.reduce((s, p) => s + p.amount, 0);
        return (
          <div className="card" key={inv.id}>
            <div className="page-header" style={{ marginBottom: 8 }}>
              <div>
                <h2 style={{ marginBottom: 2 }}>
                  {inv.number} — {inv.contract?.partyName ?? "Direct"}
                </h2>
                <p className="subtitle">
                  {user.role === "SUPER_ADMIN" ? `${inv.company.name} · ` : ""}
                  Issued {formatDate(inv.issuedOn)} · due {formatDate(inv.dueOn)}
                </p>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <StatusBadge value={inv.direction} />
                <StatusBadge value={inv.status} />
              </div>
            </div>
            <table>
              <thead>
                <tr>
                  <th>Description</th>
                  <th>Qty</th>
                  <th>Unit net</th>
                  <th>VAT %</th>
                  <th>Line total</th>
                </tr>
              </thead>
              <tbody>
                {inv.lines.map((l) => (
                  <tr key={l.id}>
                    <td>{l.description}</td>
                    <td>{l.qty}</td>
                    <td>{formatMoney(l.unitNet)}</td>
                    <td>{l.vatRate}%</td>
                    <td>{formatMoney(l.qty * l.unitNet * (1 + l.vatRate / 100))}</td>
                  </tr>
                ))}
                <tr>
                  <td colSpan={4} style={{ textAlign: "right", fontWeight: 600 }}>
                    Net {formatMoney(inv.subtotalNet)} · VAT {formatMoney(inv.vatAmount)} · Gross
                  </td>
                  <td style={{ fontWeight: 700 }}>{formatMoney(inv.totalGross)}</td>
                </tr>
                <tr>
                  <td colSpan={4} style={{ textAlign: "right" }}>
                    Paid {formatMoney(paid)} · Balance
                  </td>
                  <td style={{ fontWeight: 700, color: paid >= inv.totalGross ? "var(--green)" : "var(--amber)" }}>
                    {formatMoney(inv.totalGross - paid)}
                  </td>
                </tr>
              </tbody>
            </table>
            {canManage && !["PAID", "VOID"].includes(inv.status) && (
              <form action={recordPayment} className="inline" style={{ marginTop: 12 }}>
                <input type="hidden" name="invoiceId" value={inv.id} />
                <label className="field">
                  Amount (AED)
                  <input name="amount" type="number" min={0.01} step="0.01" required />
                </label>
                <label className="field">
                  Method
                  <select name="method">
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {labelize(m)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Reference
                  <input name="reference" placeholder="TT-…" />
                </label>
                <button className="secondary">Record payment</button>
              </form>
            )}
          </div>
        );
      })}
    </>
  );
}
