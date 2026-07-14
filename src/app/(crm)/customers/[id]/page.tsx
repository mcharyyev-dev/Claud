import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { addCommunication } from "@/lib/actions";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { COMM_CHANNELS, labelize } from "@/lib/constants";
import { StatusBadge } from "@/components/StatusBadge";

export const dynamic = "force-dynamic";

export default async function CustomerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const customerId = Number(id);
  if (!Number.isInteger(customerId)) notFound();

  const customer = await prisma.customer.findUnique({
    where: { id: customerId },
    include: {
      bookings: { include: { tour: true }, orderBy: { startDate: "desc" } },
      communications: { orderBy: { at: "desc" } },
    },
  });

  if (!customer) notFound();

  const lifetimeValue = customer.bookings
    .filter((b) => b.status !== "CANCELLED")
    .reduce((sum, b) => sum + b.totalPrice, 0);

  return (
    <>
      <div className="page-header">
        <div>
          <h1>
            {customer.name} <StatusBadge value={customer.type} />
          </h1>
          <p className="subtitle">
            Customer since {formatDate(customer.createdAt)} · Lifetime value{" "}
            {formatMoney(lifetimeValue)}
          </p>
        </div>
        <Link href="/bookings">
          <button>+ New booking</button>
        </Link>
      </div>

      <div className="two-col">
        <div className="card">
          <h2>Contact</h2>
          <dl className="meta-list">
            <div>
              <dt>Email</dt>
              <dd>{customer.email ?? "—"}</dd>
            </div>
            <div>
              <dt>Phone</dt>
              <dd>{customer.phone ?? "—"}</dd>
            </div>
            <div>
              <dt>Country</dt>
              <dd>{customer.country ?? "—"}</dd>
            </div>
            {customer.notes ? (
              <div>
                <dt>Notes</dt>
                <dd>{customer.notes}</dd>
              </div>
            ) : null}
          </dl>
        </div>

        <div className="card">
          <h2>Log communication</h2>
          <form action={addCommunication} className="grid">
            <input type="hidden" name="customerId" value={customer.id} />
            <label className="field">
              Channel
              <select name="channel">
                {COMM_CHANNELS.map((c) => (
                  <option key={c} value={c}>
                    {labelize(c)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Direction
              <select name="direction">
                <option value="OUTBOUND">Outbound</option>
                <option value="INBOUND">Inbound</option>
              </select>
            </label>
            <label className="field field-full">
              Summary
              <input type="text" name="summary" required placeholder="Asked for a group quote…" />
            </label>
            <div>
              <button type="submit" className="secondary">
                Log
              </button>
            </div>
          </form>
        </div>
      </div>

      <div className="card">
        <h2>Bookings</h2>
        {customer.bookings.length === 0 ? (
          <p className="empty">No bookings for this customer yet.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Ref</th>
                <th>Tour / Transfer</th>
                <th>Start</th>
                <th>Pax</th>
                <th>Total</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {customer.bookings.map((b) => (
                <tr key={b.id}>
                  <td>
                    <Link href={`/bookings/${b.id}`}>{b.ref}</Link>
                  </td>
                  <td>{b.tour.name}</td>
                  <td>{formatDate(b.startDate)}</td>
                  <td>{b.pax}</td>
                  <td>{formatMoney(b.totalPrice, b.currency)}</td>
                  <td>
                    <StatusBadge value={b.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="card">
        <h2>Communication history</h2>
        {customer.communications.length === 0 ? (
          <p className="empty">No communication recorded.</p>
        ) : (
          <ul className="timeline">
            {customer.communications.map((c) => (
              <li key={c.id}>
                <div className="when">
                  {formatDateTime(c.at)} · {labelize(c.channel)} · {labelize(c.direction)}
                </div>
                {c.summary}
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
