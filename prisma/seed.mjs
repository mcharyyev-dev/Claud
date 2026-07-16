import { PrismaClient } from "@prisma/client";
import { randomBytes, scryptSync } from "node:crypto";

const prisma = new PrismaClient();

// Must match src/lib/auth.ts: "<salt-hex>:<scrypt-hex>"
function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

const PASSWORD = hashPassword("demo123");

// A moment on day `offsetDays` from today at `hour` o'clock Dubai time (UTC+4).
function dubai(offsetDays, hour, minute = 0) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offsetDays);
  d.setUTCHours(hour - 4, minute, 0, 0);
  return d;
}

async function main() {
  // Wipe in dependency order (idempotent reseeding)
  const tables = [
    "payment", "invoiceLine", "invoice", "notification", "trip", "booking",
    "contractRate", "contract", "programStop", "program", "vehicle",
    "vehicleType", "district", "city", "staffTimeOff", "staffShift",
    "driverProfile", "guideProfile", "session", "user", "company",
  ];
  for (const t of tables) await prisma[t].deleteMany();

  // ---------- Shared reference data ----------
  const dubaiCity = await prisma.city.create({ data: { name: "Dubai" } });
  const abuDhabi = await prisma.city.create({ data: { name: "Abu Dhabi" } });
  const sharjah = await prisma.city.create({ data: { name: "Sharjah" } });

  const mkDistrict = (cityId, name, lat, lng) =>
    prisma.district.create({ data: { cityId, name, lat, lng } });
  const marina = await mkDistrict(dubaiCity.id, "Marina", 25.0805, 55.1403);
  const downtown = await mkDistrict(dubaiCity.id, "Downtown", 25.1972, 55.2744);
  const deira = await mkDistrict(dubaiCity.id, "Deira", 25.2711, 55.3086);
  const jbr = await mkDistrict(dubaiCity.id, "JBR", 25.0782, 55.1337);
  const palm = await mkDistrict(dubaiCity.id, "Palm Jumeirah", 25.1124, 55.139);
  const airport = await mkDistrict(dubaiCity.id, "DXB Airport", 25.2532, 55.3657);
  const corniche = await mkDistrict(abuDhabi.id, "Corniche", 24.4763, 54.3705);
  const yas = await mkDistrict(abuDhabi.id, "Yas Island", 24.4959, 54.6056);
  await mkDistrict(sharjah.id, "Al Majaz", 25.3235, 55.3844);
  void deira; void palm; void corniche; void yas;

  const mkType = (name, paxCapacity, licenseClass) =>
    prisma.vehicleType.create({ data: { name, paxCapacity, licenseClass } });
  const sedan = await mkType("Sedan", 3, "LIGHT");
  const suv = await mkType("SUV", 5, "LIGHT");
  const van = await mkType("Van", 9, "LIGHT");
  const coaster = await mkType("Coaster", 21, "HEAVY_BUS");
  const luxBus = await mkType("Luxury Bus", 45, "HEAVY_BUS");

  // ---------- Platform owner ----------
  await prisma.user.create({
    data: {
      role: "SUPER_ADMIN",
      email: "super@platform.ae",
      passwordHash: PASSWORD,
      fullName: "Umumy Admin",
      languages: "en,ru,tk",
    },
  });

  // ---------- Company 1: Desert Falcon Tours ----------
  const falcon = await prisma.company.create({
    data: {
      name: "Desert Falcon Tours LLC",
      trn: "100234567800003",
      tradeLicenseNo: "DED-812345",
    },
  });

  const fullWeekShifts = (from = "06:00", to = "23:00") => ({
    create: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startsAt: from, endsAt: to })),
  });

  const mkUser = (companyId, role, email, fullName, extra = {}) =>
    prisma.user.create({
      data: { companyId, role, email, passwordHash: PASSWORD, fullName, ...extra },
    });

  await mkUser(falcon.id, "ADMIN", "admin@falcon.ae", "Batyr Orazow", { languages: "en,ru,tk", phone: "+971501000001" });
  await mkUser(falcon.id, "OPERATION", "ops@falcon.ae", "Leyla Hasanova", { languages: "en,ru", phone: "+971501000002" });
  await mkUser(falcon.id, "ACCOUNTANT", "finance@falcon.ae", "Maral Saparowa", { languages: "en,tk", phone: "+971501000003" });

  const drvAman = await mkUser(falcon.id, "DRIVER", "aman@falcon.ae", "Aman Berdiyew", {
    languages: "en,ru,tk", phone: "+971502000001",
    driverProfile: { create: { licenseNo: "DXB-77812", licenseClasses: "LIGHT,HEAVY_BUS", rating: 4.9 } },
    shifts: fullWeekShifts(),
  });
  const drvSaid = await mkUser(falcon.id, "DRIVER", "said@falcon.ae", "Said Al Mansoori", {
    languages: "en,ar", phone: "+971502000002",
    driverProfile: { create: { licenseNo: "DXB-55231", licenseClasses: "LIGHT", rating: 4.6 } },
    shifts: fullWeekShifts(),
  });
  const drvIgor = await mkUser(falcon.id, "DRIVER", "igor@falcon.ae", "Igor Petrov", {
    languages: "en,ru", phone: "+971502000003",
    driverProfile: { create: { licenseNo: "DXB-90144", licenseClasses: "LIGHT,HEAVY_BUS", rating: 4.3 } },
    shifts: fullWeekShifts(),
  });
  const gdMaya = await mkUser(falcon.id, "GUIDE", "maya@falcon.ae", "Maya Rejepowa", {
    languages: "en,ru,tk", phone: "+971503000001",
    guideProfile: { create: { guideLicenseNo: "DTCM-4471", specialisations: "city_tour,desert_safari", rating: 4.8 } },
    shifts: fullWeekShifts(),
  });
  const gdOmar = await mkUser(falcon.id, "GUIDE", "omar@falcon.ae", "Omar Haddad", {
    languages: "en,ar", phone: "+971503000002",
    guideProfile: { create: { guideLicenseNo: "DTCM-5220", specialisations: "city_tour,museum", rating: 4.7 } },
    shifts: fullWeekShifts(),
  });

  const mkVehicle = (companyId, vehicleTypeId, name, plateNumber) =>
    prisma.vehicle.create({ data: { companyId, vehicleTypeId, name, plateNumber } });
  const camry = await mkVehicle(falcon.id, sedan.id, "Toyota Camry White", "DXB A 41712");
  const yukon = await mkVehicle(falcon.id, suv.id, "GMC Yukon Black", "DXB B 90233");
  await mkVehicle(falcon.id, van.id, "Toyota Hiace #1", "DXB C 55810");
  const coaster1 = await mkVehicle(falcon.id, coaster.id, "Coaster #1", "DXB E 33421");
  const coaster2 = await mkVehicle(falcon.id, coaster.id, "Coaster #2", "DXB E 33988");
  await prisma.vehicle.create({
    data: { companyId: falcon.id, vehicleTypeId: luxBus.id, name: "Volvo 9700 Lux", plateNumber: "DXB F 10005", status: "MAINTENANCE" },
  });

  const cityTour = await prisma.program.create({
    data: {
      companyId: falcon.id, name: "Dubai City Tour", type: "TOUR",
      durationMinutes: 300, basePrice: 900, requiresGuide: true,
      defaultVehicleTypeId: coaster.id,
      description: "Classic half-day city highlights tour.",
      stops: { create: [
        { seq: 1, title: "Hotel pickup — Marina", offsetMinutes: 0 },
        { seq: 2, title: "Burj Khalifa & Dubai Mall photo stop", offsetMinutes: 45 },
        { seq: 3, title: "Dubai Frame", offsetMinutes: 130 },
        { seq: 4, title: "Gold & Spice Souks, Deira", offsetMinutes: 195 },
        { seq: 5, title: "Return — Marina", offsetMinutes: 280 },
      ] },
    },
  });
  const safari = await prisma.program.create({
    data: {
      companyId: falcon.id, name: "Desert Safari with BBQ", type: "TOUR",
      durationMinutes: 420, basePrice: 350, requiresGuide: true,
      defaultVehicleTypeId: suv.id,
      description: "Dune bashing, camel ride, BBQ dinner and show.",
      stops: { create: [
        { seq: 1, title: "Hotel pickup", offsetMinutes: 0 },
        { seq: 2, title: "Al Marmoom desert camp", offsetMinutes: 60 },
        { seq: 3, title: "BBQ dinner & show", offsetMinutes: 240 },
        { seq: 4, title: "Drop-off at hotel", offsetMinutes: 400 },
      ] },
    },
  });
  const transfer = await prisma.program.create({
    data: {
      companyId: falcon.id, name: "DXB Airport → Marina Transfer", type: "TRANSFER",
      durationMinutes: 60, basePrice: 180, requiresGuide: false,
      defaultVehicleTypeId: sedan.id,
    },
  });
  const auhTrip = await prisma.program.create({
    data: {
      companyId: falcon.id, name: "Abu Dhabi Day Trip", type: "TOUR",
      durationMinutes: 600, basePrice: 1400, requiresGuide: true,
      defaultVehicleTypeId: coaster.id,
      stops: { create: [
        { seq: 1, title: "Dubai pickup", offsetMinutes: 0 },
        { seq: 2, title: "Sheikh Zayed Grand Mosque", offsetMinutes: 120 },
        { seq: 3, title: "Corniche lunch", offsetMinutes: 300 },
        { seq: 4, title: "Yas Island / Ferrari World", offsetMinutes: 420 },
        { seq: 5, title: "Return to Dubai", offsetMinutes: 560 },
      ] },
    },
  });

  const silkRoad = await prisma.contract.create({
    data: {
      companyId: falcon.id, partyType: "CUSTOMER", partyName: "Silk Road Travel LLP",
      partyTrn: "100998877600003", contactEmail: "booking@silkroad.tm",
      startsOn: dubai(-120, 0), endsOn: dubai(245, 0), vatRate: 5,
      rates: { create: [
        { programId: cityTour.id, vehicleTypeId: coaster.id, rate: 850 },
        { programId: safari.id, vehicleTypeId: suv.id, rate: 320 },
        { programId: transfer.id, vehicleTypeId: sedan.id, rate: 150 },
        { programId: auhTrip.id, vehicleTypeId: coaster.id, rate: 1300 },
      ] },
    },
  });
  await prisma.contract.create({
    data: {
      companyId: falcon.id, partyType: "SUPPLIER", partyName: "Al Wasl Fleet Rentals",
      contactEmail: "ops@alwasl.ae", startsOn: dubai(-200, 0), endsOn: dubai(165, 0),
    },
  });

  // ---------- Falcon bookings ----------
  let refNo = 0;
  const ref = () => `BK-${new Date().getFullYear()}-${String(++refNo).padStart(4, "0")}`;
  const mkBooking = (data) =>
    prisma.booking.create({ data: { companyId: falcon.id, ref: ref(), ...data } });

  // Tomorrow, CONFIRMED, waiting for auto-dispatch (the demo booking)
  await mkBooking({
    contractId: silkRoad.id, programId: cityTour.id, vehicleTypeId: coaster.id,
    startsAt: dubai(1, 9), endsAt: dubai(1, 14), pax: 18,
    pickupDistrictId: marina.id, pickupDetails: "Address Dubai Marina, main lobby",
    guestName: "Silk Road group #A-114", requiredLanguages: "ru",
    preferredLanguages: "tk", priceNet: 850, status: "CONFIRMED",
  });
  await mkBooking({
    contractId: silkRoad.id, programId: safari.id, vehicleTypeId: suv.id,
    startsAt: dubai(1, 14, 30), endsAt: dubai(1, 21, 30), pax: 5,
    pickupDistrictId: jbr.id, pickupDetails: "Rixos Premium JBR",
    guestName: "Aliyev family", requiredLanguages: "ru", priceNet: 320, status: "CONFIRMED",
  });
  await mkBooking({
    programId: transfer.id, vehicleTypeId: sedan.id,
    startsAt: dubai(1, 11), endsAt: dubai(1, 12), pax: 2,
    pickupDistrictId: airport.id, pickupDetails: "Flight FZ 718, Terminal 2",
    guestName: "Mr. & Mrs. Chen", requiredLanguages: "", priceNet: 180, status: "CONFIRMED",
  });

  // Today, already dispatched (visible on the dispatch board)
  const todaySafari = await mkBooking({
    contractId: silkRoad.id, programId: safari.id, vehicleTypeId: suv.id,
    startsAt: dubai(0, 15), endsAt: dubai(0, 22), pax: 4,
    pickupDistrictId: downtown.id, pickupDetails: "Palace Downtown",
    guestName: "Nazarov group", requiredLanguages: "ru", priceNet: 320, status: "DISPATCHED",
  });
  await prisma.trip.create({
    data: {
      companyId: falcon.id, bookingId: todaySafari.id, vehicleId: yukon.id,
      driverId: drvIgor.id, guideId: gdMaya.id,
      plannedStart: dubai(0, 15), plannedEnd: dubai(0, 22),
      status: "ACCEPTED", dispatchScore: 71.3, dispatchMode: "AUTO",
    },
  });

  // Completed history (last two weeks) for reports & invoicing
  const history = [
    { program: cityTour, vt: coaster, vehicle: coaster1, driver: drvAman, guide: gdMaya, day: -3, hour: 9, dur: 5, pax: 20, net: 850 },
    { program: cityTour, vt: coaster, vehicle: coaster2, driver: drvIgor, guide: gdOmar, day: -5, hour: 9, dur: 5, pax: 17, net: 850 },
    { program: safari, vt: suv, vehicle: yukon, driver: drvSaid, guide: gdOmar, day: -4, hour: 15, dur: 7, pax: 5, net: 320 },
    { program: auhTrip, vt: coaster, vehicle: coaster1, driver: drvAman, guide: gdMaya, day: -7, hour: 8, dur: 10, pax: 19, net: 1300 },
    { program: transfer, vt: sedan, vehicle: camry, driver: drvSaid, guide: null, day: -2, hour: 10, dur: 1, pax: 3, net: 150 },
    { program: safari, vt: suv, vehicle: yukon, driver: drvIgor, guide: gdMaya, day: -9, hour: 15, dur: 7, pax: 6, net: 320 },
    { program: cityTour, vt: coaster, vehicle: coaster2, driver: drvAman, guide: gdMaya, day: -11, hour: 9, dur: 5, pax: 21, net: 850 },
  ];
  const completedBookings = [];
  for (const h of history) {
    const b = await mkBooking({
      contractId: silkRoad.id, programId: h.program.id, vehicleTypeId: h.vt.id,
      startsAt: dubai(h.day, h.hour), endsAt: dubai(h.day, h.hour + h.dur),
      pax: h.pax, pickupDistrictId: marina.id, guestName: "Silk Road group",
      priceNet: h.net, status: "COMPLETED",
    });
    completedBookings.push(b);
    await prisma.trip.create({
      data: {
        companyId: falcon.id, bookingId: b.id, vehicleId: h.vehicle.id,
        driverId: h.driver.id, guideId: h.guide?.id ?? null,
        plannedStart: b.startsAt, plannedEnd: b.endsAt,
        actualStart: b.startsAt, actualEnd: b.endsAt,
        status: "COMPLETED", dispatchMode: "AUTO",
      },
    });
  }

  // Invoice the completed work (RECEIVABLE, 5% VAT), partially paid
  const subtotal = history.reduce((s, h) => s + h.net, 0);
  const vat = Math.round(subtotal * 0.05 * 100) / 100;
  const invoice = await prisma.invoice.create({
    data: {
      companyId: falcon.id, number: `INV-${new Date().getFullYear()}-0001`,
      direction: "RECEIVABLE", contractId: silkRoad.id,
      issuedOn: dubai(-1, 10), dueOn: dubai(29, 0),
      subtotalNet: subtotal, vatAmount: vat, totalGross: subtotal + vat,
      status: "PARTIALLY_PAID",
      lines: { create: completedBookings.map((b, i) => ({
        bookingId: b.id, description: `${history[i].program.name} — ${b.ref}`,
        qty: 1, unitNet: history[i].net, vatRate: 5,
      })) },
    },
  });
  await prisma.payment.create({
    data: { invoiceId: invoice.id, amount: 2000, method: "BANK_TRANSFER", reference: "TT-99812" },
  });

  // A payable supplier invoice
  await prisma.invoice.create({
    data: {
      companyId: falcon.id, number: `INV-${new Date().getFullYear()}-S001`,
      direction: "PAYABLE", issuedOn: dubai(-6, 10), dueOn: dubai(24, 0),
      subtotalNet: 3200, vatAmount: 160, totalGross: 3360, status: "ISSUED",
      lines: { create: [{ description: "Coaster rental — Al Wasl Fleet, weekly", qty: 1, unitNet: 3200 }] },
    },
  });

  // Time off example: Said is off the day after tomorrow
  await prisma.staffTimeOff.create({
    data: { userId: drvSaid.id, startsAt: dubai(2, 0), endsAt: dubai(2, 23), reason: "Personal leave" },
  });

  // ---------- Company 2: Marina Star Transport (proves isolation) ----------
  const marinaStar = await prisma.company.create({
    data: { name: "Marina Star Transport", trn: "100776655400003", tradeLicenseNo: "DED-905511" },
  });
  await mkUser(marinaStar.id, "ADMIN", "admin@marinastar.ae", "Rustam Kadyrov", { languages: "en,ru" });
  const msDriver = await mkUser(marinaStar.id, "DRIVER", "ali@marinastar.ae", "Ali Hassan", {
    languages: "en,ar",
    driverProfile: { create: { licenseNo: "DXB-11002", licenseClasses: "LIGHT" } },
    shifts: fullWeekShifts(),
  });
  const msVan = await mkVehicle(marinaStar.id, van.id, "Hiace Silver", "DXB K 77123");
  const msTransfer = await prisma.program.create({
    data: {
      companyId: marinaStar.id, name: "Hotel → Global Village Shuttle", type: "TRANSFER",
      durationMinutes: 90, basePrice: 260, defaultVehicleTypeId: van.id,
    },
  });
  const msBooking = await prisma.booking.create({
    data: {
      companyId: marinaStar.id, ref: `BK-${new Date().getFullYear()}-0001`,
      programId: msTransfer.id, vehicleTypeId: van.id,
      startsAt: dubai(0, 17), endsAt: dubai(0, 18, 30), pax: 8,
      guestName: "Hilton group", priceNet: 260, status: "DISPATCHED",
    },
  });
  await prisma.trip.create({
    data: {
      companyId: marinaStar.id, bookingId: msBooking.id, vehicleId: msVan.id,
      driverId: msDriver.id, plannedStart: msBooking.startsAt, plannedEnd: msBooking.endsAt,
      status: "ASSIGNED", dispatchMode: "MANUAL",
    },
  });

  console.log("Seeded.");
  console.log("Logins (password for all: demo123):");
  console.log("  super@platform.ae      — Super Admin (global)");
  console.log("  admin@falcon.ae        — Company admin, Desert Falcon Tours");
  console.log("  ops@falcon.ae          — Operation staff");
  console.log("  finance@falcon.ae     — Accountant");
  console.log("  aman@falcon.ae         — Driver");
  console.log("  maya@falcon.ae         — Tour guide");
  console.log("  admin@marinastar.ae    — Company admin, Marina Star Transport");
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
