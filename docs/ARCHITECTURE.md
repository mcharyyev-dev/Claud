# Multi-Tenant Transport & Tourism CRM / Dispatch System — Architecture

Target market: **UAE** (AED currency, 5% VAT, TRN registration, Asia/Dubai timezone).

Three deliverables live in this repo:

| Artifact | Path |
|---|---|
| Database schema (PostgreSQL + Row-Level Security) | [`db/schema.sql`](../db/schema.sql) |
| Multi-tenant restriction middleware (TypeScript) | [`src/core/tenant-middleware.ts`](../src/core/tenant-middleware.ts) |
| Smart automated dispatch algorithm (TypeScript) | [`src/core/smart-dispatch.ts`](../src/core/smart-dispatch.ts) |

---

## 1. Multi-Tenancy Model

**Shared database, shared schema, tenant discriminator column** — every
tenant-owned table carries a `company_id`, and isolation is enforced at three
independent layers, so a single bug never leaks a firm's data:

```
Request ──► [HTTP middleware]  authenticates JWT → TenantContext {userId, role, companyId}
        ──► [ORM query guard]  force-injects companyId into every read & write
        ──► [Postgres RLS]     SET LOCAL app.company_id → policies fence even raw SQL
```

- **Companies (firmalar)** register into the `companies` table
  (`PENDING_APPROVAL → ACTIVE`); each operates in its own isolated slice.
- **Super Admin (Umumy Admin)** is a global user (`company_id IS NULL`,
  role `SUPER_ADMIN`). RLS policies grant it visibility into **all**
  companies, staff, fleets, bookings, and finances. Every cross-tenant access
  is written to `audit_log`.
- Shared reference data (UAE cities, districts, standard vehicle types) uses
  `company_id IS NULL` rows readable by all tenants; each tenant may add its
  own custom rows on top.

Why this model over database-per-tenant: one connection pool, trivial global
reporting for the Super Admin, cheap onboarding (INSERT one row), and RLS
gives near-schema-level isolation. If a flagship tenant later demands
physical isolation, the discriminator column makes extraction into a
dedicated DB a straight `COPY WHERE company_id = …`.

## 2. User Roles (5 per company + platform owner)

| Role | Turkmen | Scope |
|---|---|---|
| `SUPER_ADMIN` | Umumy Admin | Global DB: all companies, staff, admins |
| `ADMIN` | Firmanyň ýolbaşçysy | Full control of own company, settings, contracts, staff |
| `OPERATION` | Operasiýa işgäri | Bookings, daily dispatch, programs, status updates |
| `ACCOUNTANT` | Buhgalter | Invoices, supplier/customer payments, VAT |
| `DRIVER` | Şofýor | Assigned trips, routes, pax counts, status updates |
| `GUIDE` | Ekskursiýa ýolbaşçysy | Assigned tour programs, timings, group details |

Enforced by `requireRole(…)` guards in the middleware; `DRIVER`/`GUIDE` API
surfaces are additionally row-filtered to `trips.driver_id / guide_id = self`.

## 3. Module → Table Map

| Module | Tables |
|---|---|
| Contracts | `contracts` (party type, dates, **VAT % default 5**, credit terms), `contract_rates` (custom price per program × vehicle type) |
| Locations | `cities` (Dubai, Abu Dhabi…), `districts` (Marina, Downtown, Deira…) with centroids for route scoring |
| Programs | `programs` (tours/transfers/charters), `program_stops` (ordered itinerary) |
| Fleet | `vehicle_types` (Sedan, SUV, Van, Coaster, Luxury Bus), `vehicles` (names, plate numbers), `vehicle_live_state` (real-time position + current destination), `vehicle_maintenance_windows` |
| Staff profiles | `driver_profiles` (license classes, languages, rating), `guide_profiles` (languages, specialisations), `staff_shifts`, `staff_time_off` |
| Bookings & dispatch | `bookings` (pax, pickup, language requirements, VAT-computed pricing), `trips` (the dispatch unit), `trip_status_events` (audit trail) |
| Notifications | `notifications` (queued trip payloads per driver/guide) |
| Finance | `invoices` (receivable/payable), `invoice_lines` (VAT per line), `payments` |
| Compliance | `audit_log` (incl. Super Admin cross-tenant access) |

## 4. Smart Dispatch — how it decides

```
CONFIRMED booking
   │
   ▼
HARD FILTERS (eliminate)                    SCORING (rank survivors)
├─ vehicle type & pax capacity              ├─ preferred-language matches  (15/lang)
├─ no maintenance window overlap            ├─ proximity: last drop-off →
├─ no trip overlap (±45 min turnaround)     │    pickup, halves every 8 km  (≤30)
├─ driver license class                     ├─ fairness: fewest trips today (≤20)
├─ shift covers the whole window            ├─ staff rating                 (≤10)
├─ no time-off overlap                      └─ fleet-wear balancing         (≤10)
└─ required languages (ALL spoken)
   │
   ▼
best vehicle + best driver (+ best guide if program requires one)
   │
   ▼
ATOMIC COMMIT — one transaction: SELECT … FOR UPDATE on the chosen rows,
re-check overlaps, INSERT trip, booking → DISPATCHED.
ConflictError → re-plan (max 3 attempts); still failing → operations queue.
   │
   ▼
NOTIFY — push payload (trip sheet: program, timings, pickup, pax, vehicle,
itinerary, counterpart contact) to the Driver and the Tour Guide.
```

Weights are per-company tunable (`DispatchWeights`); shift checks are done in
the company's timezone (Asia/Dubai wall-clock). When no combination survives
the hard filters, the booking lands in the operations exception queue with a
machine-readable `failureReason` instead of a silent failure.

## 5. Dashboard, Analytics & Reports

Reporting reads from SQL views (already in the schema), all tenant-filtered
by the same RLS policies — the Super Admin sees them globally:

- `v_revenue_monthly` — net revenue, **VAT collected**, gross, per month
- `v_fleet_utilization` — booked hours vs. 12 h/day baseline, per vehicle per day
- `v_driver_performance` — completed trips, late starts, rating
- `v_popular_programs` — bookings, pax, and revenue per program

The dynamic dashboard is these views plus live tables: today's trips by
status, `vehicle_live_state` for the fleet map, unassigned bookings, and
overdue invoices.

## 6. Suggested Service Topology

Monolith-first (Next.js API routes or NestJS), organized by module, with the
dispatch engine callable both synchronously (operation staff clicks
"Auto-assign") and from a queue worker (auto-dispatch on booking
confirmation). Postgres is the only stateful dependency; notifications go
out through a provider-agnostic queue (push/WhatsApp/SMS adapters).
