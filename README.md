# VoyageCRM

A CRM (Customer Relationship Management) system for the **transport and tourism sector** — manage customers, bookings, tours & transfers, fleet, drivers, and payments in one place.

## Features

- **Customers** — individuals, corporate clients, and travel agencies, with full contact history
- **Bookings** — the heart of the system: inquiry → quoted → confirmed → paid → completed pipeline, tied to tours/transfers, dates, and passenger counts
- **Tours & Transfers** — your product catalog: tour packages, airport transfers, charters, and scheduled routes with pricing and capacity
- **Fleet & Drivers** — vehicles and drivers with assignment to bookings
- **Payments** — deposits and balances tracked per booking
- **Dashboard** — upcoming departures, revenue, and pipeline at a glance

## Multi-tenant architecture (UAE market)

The multi-tenant Transport & Tourism CRM / Dispatch design lives alongside the demo app:

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — roles, tenancy model, module map
- [`db/schema.sql`](db/schema.sql) — PostgreSQL schema with Row-Level Security tenant isolation
- [`src/core/tenant-middleware.ts`](src/core/tenant-middleware.ts) — multi-tenant restriction middleware
- [`src/core/smart-dispatch.ts`](src/core/smart-dispatch.ts) — smart automated dispatch algorithm

## Tech stack

- [Next.js](https://nextjs.org/) (App Router, React Server Components, Server Actions)
- [Prisma](https://www.prisma.io/) ORM with SQLite (easy to switch to PostgreSQL for production)
- TypeScript

## Getting started

```bash
npm install
npm run setup   # creates the SQLite database and seeds demo data
npm run dev     # http://localhost:3000
```

## Project structure

```
prisma/schema.prisma   # data model (Customer, Booking, Tour, Vehicle, Driver, Payment, Communication)
prisma/seed.mjs        # demo data
src/app/               # pages: dashboard, customers, bookings, tours, fleet
src/lib/               # Prisma client, server actions, helpers
```
