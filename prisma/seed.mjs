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

  // Geography: countries → regions → cities
  const turkmenistan = await prisma.country.create({
    data: { name: "Turkmenistan", code: "TM" },
  });
  const turkiye = await prisma.country.create({
    data: { name: "Türkiye", code: "TR" },
  });
  const uae = await prisma.country.create({
    data: { name: "United Arab Emirates", code: "AE" },
  });

  const [ahal, balkan, mary, marmara] = await Promise.all([
    prisma.region.create({ data: { name: "Ahal", countryId: turkmenistan.id } }),
    prisma.region.create({ data: { name: "Balkan", countryId: turkmenistan.id } }),
    prisma.region.create({ data: { name: "Mary", countryId: turkmenistan.id } }),
    prisma.region.create({ data: { name: "Marmara", countryId: turkiye.id } }),
  ]);

  const [ashgabat, awaza, maryCity, istanbul, dubai] = await Promise.all([
    prisma.city.create({
      data: { name: "Ashgabat", countryId: turkmenistan.id, regionId: ahal.id },
    }),
    prisma.city.create({
      data: { name: "Awaza", countryId: turkmenistan.id, regionId: balkan.id },
    }),
    prisma.city.create({
      data: { name: "Mary", countryId: turkmenistan.id, regionId: mary.id },
    }),
    prisma.city.create({
      data: { name: "Istanbul", countryId: turkiye.id, regionId: marmara.id },
    }),
    prisma.city.create({ data: { name: "Dubai", countryId: uae.id } }),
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
        cityId: ashgabat.id,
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
        cityId: ashgabat.id,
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
        cityId: maryCity.id,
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

  const [aina, kerim] = await Promise.all([
    prisma.guide.create({
      data: {
        name: "Aina Berdiyeva",
        phone: "+993 65 000002",
        languages: "English, Russian, Turkmen",
      },
    }),
    prisma.guide.create({
      data: {
        name: "Kerim Atayev",
        phone: "+993 65 000003",
        languages: "English, German",
      },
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

  // Dispatch trips: one live today, one scheduled with the city-tour booking
  function utcDay(offsetDays) {
    const d = new Date(now + offsetDays * day);
    d.setUTCHours(0, 0, 0, 0);
    return d;
  }

  await prisma.trip.create({
    data: {
      date: utcDay(0),
      pickupTime: "09:00",
      pickupLocation: "Hotel Arkadag, lobby",
      dropoffLocation: "Ashgabat International Airport, T1",
      fromCityId: ashgabat.id,
      toCityId: ashgabat.id,
      vehicleId: sprinter.id,
      driverId: maria.id,
      pax: 3,
      status: "EN_ROUTE",
      notes: "Ad-hoc airport transfer, flight T5 561.",
    },
  });

  await prisma.trip.create({
    data: {
      bookingId: b1.id,
      date: utcDay(3),
      pickupTime: "08:30",
      pickupLocation: "Hotel pickup",
      fromCityId: ashgabat.id,
      toCityId: ashgabat.id,
      vehicleId: sprinter.id,
      driverId: ali.id,
      guideId: aina.id,
      pax: 2,
      status: "ASSIGNED",
    },
  });

  await prisma.trip.create({
    data: {
      bookingId: b3.id,
      date: utcDay(20),
      pickupTime: "07:00",
      fromCityId: ashgabat.id,
      toCityId: maryCity.id,
      guideId: kerim.id,
      pax: 10,
      status: "SCHEDULED",
      notes: "Coach to be confirmed after group size is final.",
    },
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

  console.log(
    "Seeded demo data: customers, products, bookings, fleet, drivers, guides, destinations & dispatch trips."
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
