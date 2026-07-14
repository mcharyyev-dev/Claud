# VoyageCRM

A CRM (Customer Relationship Management) system for the **transport and tourism sector** — manage customers, bookings, tours & transfers, fleet, drivers, and payments in one place.

## Features

- **Dispatch** — a day-by-day trip board: schedule trips (from bookings or ad-hoc), assign vehicle + driver + tour guide, and track them scheduled → assigned → en route → completed; driver/vehicle/guide availability stays in sync
- **Customers** — individuals, corporate clients, and travel agencies, with full contact history
- **Bookings** — the heart of the system: inquiry → quoted → confirmed → paid → completed pipeline, tied to tours/transfers, dates, and passenger counts
- **Tours & Transfers** — your product catalog: tour packages, airport transfers, charters, and scheduled routes with pricing, capacity, and destination city
- **Fleet** — vehicles with status and trip history
- **Drivers & Guides** — driver and tour-guide management with availability status and languages
- **Destinations** — the countries, regions, and cities you operate in, linked to tours and dispatch trips
- **Payments** — deposits and balances tracked per booking
- **Dashboard** — today's trips, upcoming departures, revenue, and pipeline at a glance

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
prisma/schema.prisma   # data model (Customer, Booking, Tour, Vehicle, Driver, Guide, Trip, Country, Region, City, Payment, Communication)
prisma/seed.mjs        # demo data
src/app/               # pages: dashboard, dispatch, customers, bookings, tours, fleet, team, destinations
src/lib/               # Prisma client, server actions, helpers
```
