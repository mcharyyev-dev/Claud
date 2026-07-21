# Transport & Tourism CRM

A multi-tenant CRM & operations platform for transport and tourism companies, built from the
**Transport & Tourism CRM System Specification** (fleet, drivers, tour guides, programs, dispatch,
contracts, finance, HR and reporting).

## What's implemented

**Multi-tenancy** — every operational record is scoped to a `tenantId` (Company). A tenant switcher
in the sidebar plays the Super-Admin role: manage companies, switch between fully isolated
workspaces, and view the platform-wide audit log.

**All spec modules with full CRUD** (config-driven — see `src/lib/modules.ts`):
Companies, Users & Roles, Customers, Suppliers, Cities, Regions, Vehicle Types, Vehicles, Drivers,
Program Types, Programs (+ per-vehicle-type standard prices), Programs Operation, Tour Guide Types,
Tour Guides, Contracts (+ line items with negotiated rates), Fuel Details, Maintenance, Off-Day
Schedule, Salary Structures, Payroll Runs, Expense Types, Expenses, Customer Invoices (+ line
items), Supplier Bills, HR/Employees, and a read-only History/Audit Log.

Every module gets: list view with search + status filter, create/edit forms, **soft-delete with
restore**, **CSV export** (current data or an import template), and **CSV import** with row-by-row
validation and per-row error reporting.

**Business rules from the spec:**
- Regions require an existing parent City; a City referenced by regions/vehicles/drivers/programs
  cannot be deleted, only deactivated.
- **Dispatch engine** (`/dispatch`): manual and auto-assignment of driver + vehicle (+ guide when the
  program requires one). Hard blocks enforced on every assignment: vehicle not Active/in
  maintenance, expired registration/insurance/license, driver/guide approved off-day, vehicle-type
  and destination-city eligibility, and same-day double booking. Auto-assign load-balances across
  eligible, available drivers/vehicles; blocked operations are surfaced as "needs manual assignment".
- **Contract pricing**: an operation's price is looked up from the active Contract line item matching
  Customer + Program + Vehicle Type + date, falling back to the Program's standard price, else
  flagged for manual confirmation.
- **Invoicing**: one click generates draft Customer Invoices from all Completed, unbilled operations,
  grouped per customer, with VAT and line items per trip; operations are marked Invoiced.
- **Dashboard**: revenue/expenses/receivables, fleet status, today's operations, unassigned ops,
  off-day snapshot, top customers, and 30-day expiry alerts (vehicle registration & insurance,
  driver/guide licenses, staff visas, contracts, due/overdue maintenance).
- **Audit log**: every create/update/delete/restore/import/export/dispatch action is recorded
  automatically and is searchable and exportable.

## Tech stack

- [Next.js](https://nextjs.org/) (App Router, React Server Components, Server Actions)
- [Prisma](https://www.prisma.io/) ORM with SQLite (swap the datasource for PostgreSQL in production)
- TypeScript; all mutations are server actions

## Getting started

```bash
npm install
npm run setup   # creates the SQLite database and seeds two demo companies
npm run dev     # http://localhost:3000
```

The seed creates **Falcon Transport & Tours LLC** (full demo data: fleet, drivers, guides, programs,
a B2B contract with negotiated rates, operations in every state, off-days, fuel, maintenance,
payroll, expenses, an overdue invoice) and **Oasis Desert Adventures** (minimal data, to demonstrate
tenant isolation).

## Project structure

```
prisma/schema.prisma        # full data model (all spec entities, tenant-scoped, soft-deletes)
prisma/seed.mjs             # demo data for two tenants
src/lib/modules.ts          # module registry: fields/relations config that drives all CRUD screens
src/lib/actions.ts          # server actions: CRUD, CSV import, dispatch engine, pricing, invoicing
src/lib/queries.ts          # shared list/FK-option queries
src/app/page.tsx            # dashboard (KPIs, alerts, today's ops)
src/app/dispatch/page.tsx   # dispatch board (manual + auto assignment)
src/app/m/[module]/…        # generic list / new / edit / import pages for every module
src/app/api/export/[module] # CSV export + import templates
```

## Notes / next steps

- Authentication and per-role permission enforcement (RBAC) are modeled (Users & Roles) but not
  wired to a login flow yet; the app currently runs as an admin.
- Excel (.xlsx) import/export is implemented as CSV, which Excel opens natively.
- File attachments, notifications, and the driver/guide mobile view are listed in the spec and are
  natural follow-ups on this schema.
