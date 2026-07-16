# VoyageCRM — Multi-Tenant Transport & Tourism CRM / Dispatch (UAE)

A multi-tenant CRM and **smart dispatch system** for transport and tourism companies in the
UAE. Companies (firmalar) register on the platform and operate in isolated environments;
the **Super Admin (Umumy Admin)** sees the global database — every company, its staff,
fleet, bookings and revenue.

## Roles

| Login (demo) | Role | What they see |
|---|---|---|
| `super@platform.ae` | Super Admin | Global DB: all companies, staff, admins, reports |
| `admin@falcon.ae` | Company Admin (Firmanyň ýolbaşçysy) | Full control: bookings, dispatch, fleet, contracts, staff, finance, reports |
| `ops@falcon.ae` | Operation Staff | Bookings, dispatch board, programs, fleet |
| `finance@falcon.ae` | Accountant (Buhgalter) | Contracts, invoices, payments, VAT position |
| `aman@falcon.ae` | Driver (Şofýor) | Assigned trips, routes, pax, Accept → Start → Complete |
| `maya@falcon.ae` | Tour Guide (Ekskursiýa ýolbaşçysy) | Assigned tours, timings, group details |
| `admin@marinastar.ae` | Admin of the 2nd demo company | Proves tenant isolation |

Password for every demo account: **`demo123`**.

## Getting started

```bash
npm install
npm run setup   # creates the SQLite database and seeds two demo companies
npm run dev     # http://localhost:3000 → /login
```

Try it: sign in as `ops@falcon.ae`, open **Dispatch**, and hit **⚡ Auto-dispatch** on the
Dubai City Tour — the engine picks a Coaster, a Russian-speaking driver with a HEAVY_BUS
license, and a Russian-speaking guide, then notifies both. The seeded Desert Safari
deliberately cannot be dispatched (the only ru guide is already booked) so you can see the
exception path.

## Modules

- **Bookings** — pipeline with per-contract pricing and UAE VAT (5% default)
- **Smart dispatch** — hard filters (vehicle type/capacity, license class, shift coverage,
  time off, trip overlap with turnaround buffer, required languages) + weighted scoring
  (preferred languages, proximity, fairness, rating, fleet-wear balancing); atomic
  assignment with conflict retry; trip-sheet notifications to driver & guide
- **Fleet** — vehicle types (Sedan, SUV, Van, Coaster, Luxury Bus), inventory with plate
  numbers, live "where is it going" (nirä gitmeli) view, maintenance toggle
- **Programs** — tours/transfers with ordered itineraries
- **Contracts** — supplier & customer agreements, custom rates per program × vehicle type,
  VAT %, validity dates
- **Finance** — receivable/payable invoices, payments, output/input VAT position
- **Reports** — revenue & VAT, fleet utilization %, driver performance, popular programs
- **Super Admin** — global view + registering new companies

## Production architecture

The SQLite/Prisma app is the working reference implementation. The production-grade design
lives alongside it:

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — roles, tenancy model, module map
- [`db/schema.sql`](db/schema.sql) — PostgreSQL schema with **Row-Level Security** tenant
  isolation (validated on PostgreSQL 16, including an isolation smoke test)
- [`src/core/tenant-middleware.ts`](src/core/tenant-middleware.ts) — three-layer tenant
  restriction middleware (HTTP → ORM guard → DB RLS)
- [`src/core/smart-dispatch.ts`](src/core/smart-dispatch.ts) — the dispatch engine
  (framework-agnostic; the app consumes it via `src/lib/dispatch-repo.ts`)

## Tech stack

- Next.js (App Router, React Server Components, Server Actions)
- Prisma ORM with SQLite for dev (PostgreSQL schema provided for production)
- Cookie sessions with scrypt password hashing; role-based navigation and guards
- TypeScript end-to-end

## Tests

Browser smoke test (23 checks: dispatch success + refusal, driver/guide flows, tenant
isolation, super-admin global view):

```bash
npm run setup && npx next start &
node scripts/e2e.mjs          # BASE_URL / CHROMIUM_BIN env vars optional
```

## Project structure

```
prisma/schema.prisma    # multi-tenant data model (Company, User+roles, Contract, Program,
                        # Vehicle, Booking, Trip, Invoice, …)
prisma/seed.mjs         # 2 demo companies, staff of every role, fleet, bookings, invoices
src/core/               # dispatch engine + tenant middleware (framework-agnostic)
src/lib/                # auth/sessions, server actions, Prisma dispatch repository
src/app/                # pages: dashboard, admin (global), bookings, dispatch, fleet,
                        # programs, contracts, staff, finance, reports, my-trips, my-tours
db/schema.sql           # production PostgreSQL schema with Row-Level Security
scripts/e2e.mjs         # end-to-end browser smoke test
```
