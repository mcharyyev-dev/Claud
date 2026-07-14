# VoyageCRM

A CRM and **dispatch** system for the **transport and tourism sector** — manage customers, bookings, tours & transfers, fleet, drivers, payments, and day-of-operations dispatch in one place.

## Features

- **Public website** — customer-facing homepage at `/` with the live tour/transfer catalog and a booking request form; requests land in the CRM as inquiries with the customer and communication log created automatically (staff area lives at `/dashboard`)
- **Dispatch board** — the daily operations hub: schedule trips (pickups, transfers, tour departures), assign vehicles & drivers with automatic double-booking conflict detection, and advance each trip through unassigned → assigned → dispatched → en route → completed, with live vehicle/driver availability
- **Customers** — individuals, corporate clients, and travel agencies, with full contact history
- **Bookings** — the heart of the system: inquiry → quoted → confirmed → paid → completed pipeline, tied to tours/transfers, dates, and passenger counts, with dispatch trips scheduled per booking
- **Tours & Transfers** — your product catalog: tour packages, airport transfers, charters, and scheduled routes with pricing and capacity
- **Fleet & Drivers** — vehicles and drivers with assignment to bookings
- **Payments** — deposits and balances tracked per booking
- **Dashboard** — upcoming departures, revenue, and pipeline at a glance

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
prisma/schema.prisma   # data model (Customer, Booking, Trip, Tour, Vehicle, Driver, Payment, Communication)
prisma/seed.mjs        # demo data
src/app/(public)/      # public website: homepage + booking request form
src/app/(crm)/         # staff area: dashboard, dispatch board, customers, bookings, tours, fleet
src/lib/               # Prisma client, server actions, helpers
```
