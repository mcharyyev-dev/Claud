import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const day = 24 * 60 * 60 * 1000;
const now = Date.now();

async function main() {
  const existing = await prisma.customer.count();
  if (existing > 0) {
    console.log("Database already has data — skipping seed.");
    return;
  }

  const [jane, acme, sunway] = await Promise.all([
    prisma.customer.create({
      data: {
        name: "Jane Smith",
        type: "INDIVIDUAL",
        email: "jane.smith@example.com",
        phone: "+49 151 0000001",
        country: "Germany",
        notes: "Repeat customer, prefers morning departures.",
      },
    }),
    prisma.customer.create({
      data: {
        name: "Acme Corp Travel Desk",
        type: "CORPORATE",
        email: "travel@acme.example.com",
        phone: "+1 555 0100",
        country: "USA",
        notes: "Net-30 payment terms.",
      },
    }),
    prisma.customer.create({
      data: {
        name: "Sunway Tours Agency",
        type: "AGENCY",
        email: "ops@sunway.example.com",
        phone: "+90 212 000 0000",
        country: "Türkiye",
        notes: "10% agency commission.",
      },
    }),
  ]);

  const [cityTour, airportTransfer, desertSafari] = await Promise.all([
    prisma.tour.create({
      data: {
        name: "City Highlights Tour",
        type: "TOUR",
        description: "Full-day guided city tour including lunch and museum entry.",
        durationDays: 1,
        basePrice: 95,
        capacity: 30,
      },
    }),
    prisma.tour.create({
      data: {
        name: "Airport Transfer (Private)",
        type: "TRANSFER",
        description: "Door-to-door private airport transfer.",
        durationDays: 1,
        basePrice: 45,
        capacity: 6,
      },
    }),
    prisma.tour.create({
      data: {
        name: "3-Day Desert Safari",
        type: "TOUR",
        description: "Camping, dune driving, and stargazing with meals included.",
        durationDays: 3,
        basePrice: 480,
        capacity: 12,
      },
    }),
  ]);

  const [sprinter, coach] = await Promise.all([
    prisma.vehicle.create({
      data: { name: "Mercedes Sprinter #1", plateNumber: "TR-4521", type: "MINIBUS", seats: 16 },
    }),
    prisma.vehicle.create({
      data: { name: "Setra Coach", plateNumber: "TR-9010", type: "BUS", seats: 49 },
    }),
  ]);

  const [ali, maria] = await Promise.all([
    prisma.driver.create({
      data: { name: "Ali Rahman", phone: "+90 532 000 0001", licenseNo: "D-458812" },
    }),
    prisma.driver.create({
      data: { name: "Maria Lopez", phone: "+90 532 000 0002", licenseNo: "D-771203" },
    }),
  ]);

  const b1 = await prisma.booking.create({
    data: {
      ref: "BK-2026-0001",
      customerId: jane.id,
      tourId: cityTour.id,
      vehicleId: sprinter.id,
      driverId: ali.id,
      startDate: new Date(now + 3 * day),
      pax: 2,
      totalPrice: 190,
      status: "PAID",
      notes: "Hotel pickup at 08:30.",
    },
  });

  const b2 = await prisma.booking.create({
    data: {
      ref: "BK-2026-0002",
      customerId: acme.id,
      tourId: airportTransfer.id,
      vehicleId: sprinter.id,
      driverId: maria.id,
      startDate: new Date(now + 5 * day),
      pax: 4,
      totalPrice: 180,
      status: "CONFIRMED",
      notes: "Flight LH1302, terminal 2.",
    },
  });

  const b3 = await prisma.booking.create({
    data: {
      ref: "BK-2026-0003",
      customerId: sunway.id,
      tourId: desertSafari.id,
      startDate: new Date(now + 20 * day),
      endDate: new Date(now + 22 * day),
      pax: 10,
      totalPrice: 4320,
      status: "QUOTED",
      notes: "Group quote with agency commission applied.",
    },
  });

  await prisma.payment.createMany({
    data: [
      { bookingId: b1.id, amount: 190, method: "CARD", note: "Paid in full online" },
      { bookingId: b2.id, amount: 90, method: "BANK_TRANSFER", note: "50% deposit" },
    ],
  });

  await prisma.communication.createMany({
    data: [
      {
        customerId: jane.id,
        bookingId: b1.id,
        channel: "WHATSAPP",
        direction: "INBOUND",
        summary: "Confirmed hotel pickup point for the city tour.",
      },
      {
        customerId: acme.id,
        bookingId: b2.id,
        channel: "EMAIL",
        direction: "OUTBOUND",
        summary: "Sent booking confirmation and invoice for the deposit.",
      },
      {
        customerId: sunway.id,
        bookingId: b3.id,
        channel: "PHONE",
        direction: "OUTBOUND",
        summary: "Discussed group quote for the desert safari — awaiting confirmation.",
      },
    ],
  });

  const today = new Date();
  const at = (hours, minutes = 0, dayOffset = 0) =>
    new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() + dayOffset,
      hours,
      minutes
    );

  await Promise.all([
    prisma.trip.create({
      data: {
        ref: "TR-2026-0001",
        bookingId: b1.id,
        title: "City Highlights Tour — Jane Smith",
        pickup: "Hotel Grand, lobby",
        dropoff: "Old Town square",
        scheduledAt: at(8, 30),
        endAt: at(17, 0),
        pax: 2,
        vehicleId: sprinter.id,
        driverId: ali.id,
        status: "DISPATCHED",
        notes: "Guest prefers front seats.",
        dispatchedAt: at(8, 0),
      },
    }),
    prisma.trip.create({
      data: {
        ref: "TR-2026-0002",
        bookingId: b2.id,
        title: "Airport pickup — Acme Corp",
        pickup: "Airport Terminal 2, arrivals",
        dropoff: "Hilton Downtown",
        scheduledAt: at(14, 15),
        endAt: at(15, 30),
        pax: 4,
        vehicleId: coach.id,
        driverId: maria.id,
        status: "ASSIGNED",
        notes: "Flight LH1302 — name sign at arrivals.",
      },
    }),
    prisma.trip.create({
      data: {
        ref: "TR-2026-0003",
        title: "Cruise terminal shuttle",
        pickup: "Cruise terminal, gate B",
        dropoff: "City center hotels",
        scheduledAt: at(18, 0),
        pax: 12,
        status: "UNASSIGNED",
        notes: "Walk-in group — collect payment on board.",
      },
    }),
    prisma.trip.create({
      data: {
        ref: "TR-2026-0004",
        title: "Morning airport run",
        pickup: "Hotel Panorama",
        dropoff: "Airport Terminal 1",
        scheduledAt: at(6, 0, -1),
        endAt: at(7, 0, -1),
        pax: 3,
        vehicleId: sprinter.id,
        driverId: maria.id,
        status: "COMPLETED",
        dispatchedAt: at(5, 45, -1),
        completedAt: at(7, 5, -1),
      },
    }),
  ]);

  console.log(
    "Seeded demo data: 3 customers, 3 products, 3 bookings, fleet & drivers, 4 dispatch trips."
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
