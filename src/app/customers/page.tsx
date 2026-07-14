import Link from "next/link";
import { prisma } from "@/lib/db";
import { createCustomer } from "@/lib/actions";
import { CUSTOMER_TYPES, labelize } from "@/lib/constants";
import { StatusBadge } from "@/components/StatusBadge";

export const dynamic = "force-dynamic";

export default async function CustomersPage() {
  const customers = await prisma.customer.findMany({
    include: { _count: { select: { bookings: true } } },
    orderBy: { createdAt: "desc" },
  });

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Customers</h1>
          <p className="subtitle">Individuals, corporate clients, and travel agencies</p>
        </div>
      </div>

      <div className="card">
        <h2>New customer</h2>
        <form action={createCustomer} className="grid">
          <label className="field">
            Name
            <input type="text" name="name" required placeholder="Jane Smith / Acme Travel" />
          </label>
          <label className="field">
            Type
            <select name="type">
              {CUSTOMER_TYPES.map((t) => (
                <option key={t} value={t}>
                  {labelize(t)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Email
            <input type="email" name="email" placeholder="jane@example.com" />
          </label>
          <label className="field">
            Phone
            <input type="text" name="phone" placeholder="+1 555 0100" />
          </label>
          <label className="field">
            Country
            <input type="text" name="country" placeholder="Germany" />
          </label>
          <label className="field field-full">
            Notes
            <input type="text" name="notes" placeholder="Prefers window seats…" />
          </label>
          <div>
            <button type="submit">Add customer</button>
          </div>
        </form>
      </div>

      <div className="card">
        {customers.length === 0 ? (
          <p className="empty">No customers yet.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Type</th>
                <th>Email</th>
                <th>Phone</th>
                <th>Country</th>
                <th>Bookings</th>
              </tr>
            </thead>
            <tbody>
              {customers.map((c) => (
                <tr key={c.id}>
                  <td>
                    <Link href={`/customers/${c.id}`}>{c.name}</Link>
                  </td>
                  <td>
                    <StatusBadge value={c.type} />
                  </td>
                  <td>{c.email ?? "—"}</td>
                  <td>{c.phone ?? "—"}</td>
                  <td>{c.country ?? "—"}</td>
                  <td>{c._count.bookings}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
