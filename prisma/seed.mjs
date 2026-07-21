import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const days = (n) => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + n);
  return d;
};

async function main() {
  // Two tenants to demonstrate multi-tenancy / isolation
  const co1 = await prisma.company.create({
    data: {
      name: "Falcon Transport & Tours LLC", tradeName: "Falcon Tours", country: "UAE",
      baseCity: "Dubai", timezone: "Asia/Dubai", currency: "AED",
      contactName: "Mekan", contactEmail: "admin@falcontours.example", plan: "Pro",
      planStart: days(-90), renewalDate: days(275), status: "ACTIVE",
    },
  });
  const co2 = await prisma.company.create({
    data: {
      name: "Oasis Desert Adventures", country: "UAE", baseCity: "Abu Dhabi",
      timezone: "Asia/Dubai", currency: "AED", plan: "Standard", status: "TRIAL",
    },
  });
  const t = co1.id;

  // Cities & regions
  const [dubai, fujairah, abudhabi, sharjah] = await Promise.all(
    ["Dubai", "Fujairah", "Abu Dhabi", "Sharjah"].map((name) =>
      prisma.city.create({ data: { tenantId: t, name, country: "UAE", timezone: "Asia/Dubai" } })
    )
  );
  await prisma.region.createMany({
    data: [
      { tenantId: t, name: "DXB Airport", cityId: dubai.id },
      { tenantId: t, name: "Downtown", cityId: dubai.id },
      { tenantId: t, name: "Marina", cityId: dubai.id },
      { tenantId: t, name: "Corniche", cityId: abudhabi.id },
    ],
  });

  // Vehicle types
  const [sedan, van, coaster, bus] = await Promise.all([
    prisma.vehicleType.create({ data: { tenantId: t, name: "Sedan", capacity: 4, luggage: 2 } }),
    prisma.vehicleType.create({ data: { tenantId: t, name: "Van (7-Seat)", capacity: 7, luggage: 6 } }),
    prisma.vehicleType.create({ data: { tenantId: t, name: "15-Seat Coaster", capacity: 15, luggage: 12 } }),
    prisma.vehicleType.create({ data: { tenantId: t, name: "45-Seat Bus", capacity: 45, luggage: 40 } }),
  ]);

  // Suppliers & customers
  const supplier = await prisma.supplier.create({
    data: { tenantId: t, name: "Gulf Fleet Rentals", type: "VEHICLE", phone: "+971-50-1112222", paymentTerms: "Net 30", rating: 4 },
  });
  const [cust1, cust2, cust3] = await Promise.all([
    prisma.customer.create({ data: { tenantId: t, name: "Arabian Nights Travel Agency", type: "AGENCY", country: "UAE", cityName: "Dubai", phone: "+971-4-5556666", email: "ops@arabiannights.example", creditLimit: 50000, paymentTerms: "Net 30" } }),
    prisma.customer.create({ data: { tenantId: t, name: "TechCorp FZ-LLC", type: "CORPORATE", country: "UAE", cityName: "Dubai", email: "travel@techcorp.example", creditLimit: 20000 } }),
    prisma.customer.create({ data: { tenantId: t, name: "John Smith", type: "INDIVIDUAL", country: "UK", email: "john@example.com" } }),
  ]);

  // Vehicles
  const v1 = await prisma.vehicle.create({ data: { tenantId: t, plateNumber: "DXB A-12345", vehicleTypeId: sedan.id, make: "Toyota", model: "Camry", year: 2024, baseCityId: dubai.id, odometer: 42000, registrationExp: days(200), insuranceExp: days(25), status: "ACTIVE" } });
  const v2 = await prisma.vehicle.create({ data: { tenantId: t, plateNumber: "DXB B-77821", vehicleTypeId: coaster.id, make: "Toyota", model: "Coaster", year: 2023, baseCityId: dubai.id, odometer: 88000, registrationExp: days(340), insuranceExp: days(180), status: "ACTIVE" } });
  const v3 = await prisma.vehicle.create({ data: { tenantId: t, plateNumber: "DXB C-90455", vehicleTypeId: bus.id, make: "Mercedes", model: "Tourismo", year: 2022, baseCityId: dubai.id, odometer: 150000, registrationExp: days(15), insuranceExp: days(90), ownership: "RENTED", supplierId: supplier.id, status: "MAINTENANCE" } });
  const v4 = await prisma.vehicle.create({ data: { tenantId: t, plateNumber: "DXB D-33210", vehicleTypeId: van.id, make: "Hyundai", model: "H1", year: 2024, baseCityId: dubai.id, odometer: 21000, registrationExp: days(400), insuranceExp: days(365), status: "ACTIVE" } });

  // Drivers (eligibility drives the dispatch engine)
  const d1 = await prisma.driver.create({ data: { tenantId: t, fullName: "Ahmed Hassan", nationality: "Egypt", licenseNo: "DL-99887", licenseClass: "Light+Heavy", licenseExp: days(400), phone: "+971-50-2223333", baseCityId: dubai.id, eligibleTypeIds: `${sedan.id},${van.id},${coaster.id}`, eligibleCityIds: `${dubai.id},${fujairah.id},${sharjah.id}`, defaultVehicleId: v1.id, status: "ACTIVE", rating: 5 } });
  const d2 = await prisma.driver.create({ data: { tenantId: t, fullName: "Rashid Khan", nationality: "Pakistan", licenseNo: "DL-11223", licenseClass: "Heavy", licenseExp: days(20), phone: "+971-50-3334444", baseCityId: dubai.id, eligibleTypeIds: `${coaster.id},${bus.id}`, eligibleCityIds: `${dubai.id},${abudhabi.id}`, status: "ACTIVE", rating: 4 } });
  const d3 = await prisma.driver.create({ data: { tenantId: t, fullName: "Samir Qureshi", nationality: "India", licenseNo: "DL-55667", licenseExp: days(600), phone: "+971-50-4445555", baseCityId: dubai.id, eligibleTypeIds: `${sedan.id},${van.id}`, eligibleCityIds: `${dubai.id},${fujairah.id},${abudhabi.id},${sharjah.id}`, status: "ACTIVE", rating: 4 } });

  // Guide types & guides
  const gtLicensed = await prisma.guideType.create({ data: { tenantId: t, name: "Licensed Tour Guide", certRequired: true } });
  await prisma.guideType.create({ data: { tenantId: t, name: "Desert Safari Guide" } });
  const g1 = await prisma.guide.create({ data: { tenantId: t, fullName: "Layla Mansour", guideTypeId: gtLicensed.id, languages: "English, Arabic, French", licenseExp: days(300), baseCityId: dubai.id, eligibleCityIds: `${dubai.id},${fujairah.id},${abudhabi.id}`, status: "ACTIVE", rating: 5 } });

  // Program types & programs with standard prices
  const ptTransfer = await prisma.programType.create({ data: { tenantId: t, name: "Airport Transfer", durationUnit: "HOURS" } });
  const ptTour = await prisma.programType.create({ data: { tenantId: t, name: "City Tour", durationUnit: "HOURS", guideRequired: true } });
  const ptSafari = await prisma.programType.create({ data: { tenantId: t, name: "Desert Safari", durationUnit: "HOURS", guideRequired: true } });

  const p1 = await prisma.program.create({ data: { tenantId: t, name: "DXB Terminal 3 → Fujairah", programTypeId: ptTransfer.id, originCityId: dubai.id, destCityId: fujairah.id, durationHours: 2.5, distanceKm: 130, allowedTypeIds: `${sedan.id},${van.id}` } });
  const p2 = await prisma.program.create({ data: { tenantId: t, name: "Dubai Full-Day City Tour", programTypeId: ptTour.id, originCityId: dubai.id, destCityId: dubai.id, durationHours: 8, distanceKm: 90, allowedTypeIds: `${van.id},${coaster.id},${bus.id}`, guideRequired: true } });
  const p3 = await prisma.program.create({ data: { tenantId: t, name: "Evening Desert Safari", programTypeId: ptSafari.id, originCityId: dubai.id, destCityId: dubai.id, durationHours: 6, distanceKm: 120, allowedTypeIds: `${van.id}`, guideRequired: true } });

  await prisma.programPrice.createMany({
    data: [
      { tenantId: t, programId: p1.id, vehicleTypeId: sedan.id, price: 450 },
      { tenantId: t, programId: p1.id, vehicleTypeId: van.id, price: 650 },
      { tenantId: t, programId: p2.id, vehicleTypeId: coaster.id, price: 1800 },
      { tenantId: t, programId: p2.id, vehicleTypeId: bus.id, price: 3200 },
      { tenantId: t, programId: p3.id, vehicleTypeId: van.id, price: 900 },
    ],
  });

  // Contract with negotiated rates for the agency
  await prisma.contract.create({
    data: {
      tenantId: t, type: "CUSTOMER_B2B", reference: "AN-2026-001", customerId: cust1.id,
      startDate: days(-60), endDate: days(28), currency: "AED", paymentTerms: "Net 30",
      creditLimit: 50000, status: "ACTIVE",
      items: {
        create: [
          { tenantId: t, programId: p1.id, vehicleTypeId: sedan.id, price: 400, priceUnit: "TRIP" },
          { tenantId: t, programId: p2.id, vehicleTypeId: coaster.id, price: 1600, priceUnit: "TRIP", guideFee: 300 },
        ],
      },
    },
  });

  // Operations: completed (unbilled), today, and future unassigned
  await prisma.operation.create({ data: { tenantId: t, programId: p1.id, scheduledAt: days(-7), customerId: cust1.id, pax: 2, pickup: "DXB T3 Arrivals", dropoff: "Fujairah Rotana", destCityId: fujairah.id, reqTypeId: sedan.id, vehicleId: v1.id, driverId: d1.id, status: "COMPLETED", price: 400, priceSource: "CONTRACT" } });
  await prisma.operation.create({ data: { tenantId: t, programId: p2.id, scheduledAt: days(-3), customerId: cust1.id, pax: 12, destCityId: dubai.id, reqTypeId: coaster.id, vehicleId: v2.id, driverId: d2.id, guideId: g1.id, status: "COMPLETED", price: 1600, priceSource: "CONTRACT" } });
  await prisma.operation.create({ data: { tenantId: t, programId: p3.id, scheduledAt: days(-1), customerId: cust2.id, pax: 5, destCityId: dubai.id, reqTypeId: van.id, vehicleId: v4.id, driverId: d3.id, guideId: g1.id, status: "COMPLETED", price: 900, priceSource: "STANDARD" } });
  await prisma.operation.create({ data: { tenantId: t, programId: p1.id, scheduledAt: days(0), customerId: cust3.id, pax: 1, pickup: "DXB T1", destCityId: fujairah.id, reqTypeId: sedan.id, vehicleId: v1.id, driverId: d1.id, status: "CONFIRMED", price: 450, priceSource: "STANDARD" } });
  await prisma.operation.create({ data: { tenantId: t, programId: p1.id, scheduledAt: days(2), customerId: cust1.id, pax: 3, pickup: "DXB T3", destCityId: fujairah.id, reqTypeId: sedan.id, status: "DRAFT" } });
  await prisma.operation.create({ data: { tenantId: t, programId: p2.id, scheduledAt: days(3), customerId: cust2.id, pax: 14, destCityId: dubai.id, reqTypeId: coaster.id, status: "DRAFT", price: 1800, priceSource: "STANDARD" } });

  // Off-days (approved one blocks dispatch for that driver on that date)
  await prisma.offDay.create({ data: { tenantId: t, driverId: d3.id, startDate: days(2), endDate: days(2), type: "WEEKLY", status: "APPROVED", approvedBy: "admin" } });
  await prisma.offDay.create({ data: { tenantId: t, guideId: g1.id, startDate: days(5), endDate: days(9), type: "ANNUAL", status: "REQUESTED" } });

  // Fuel, maintenance
  await prisma.fuelLog.create({ data: { tenantId: t, vehicleId: v1.id, date: days(-2), odometer: 41800, liters: 55, cost: 170, station: "ENOC Al Quoz", driverId: d1.id } });
  await prisma.maintenance.create({ data: { tenantId: t, vehicleId: v3.id, type: "SERVICE", dueDate: days(-5), provider: "Emirates Motors", cost: 2500, status: "OVERDUE", recurrence: "every 10000 km" } });
  await prisma.maintenance.create({ data: { tenantId: t, vehicleId: v2.id, type: "INSPECTION", dueDate: days(20), status: "UPCOMING" } });

  // HR, salaries, payroll
  const e1 = await prisma.employee.create({ data: { tenantId: t, fullName: "Ahmed Hassan", position: "Driver", department: "Operations", nationality: "Egypt", visaExp: days(45), joinedAt: days(-700), driverId: d1.id } });
  const e2 = await prisma.employee.create({ data: { tenantId: t, fullName: "Layla Mansour", position: "Tour Guide", department: "Operations", visaExp: days(200), guideId: g1.id } });
  const e3 = await prisma.employee.create({ data: { tenantId: t, fullName: "Fatima Al Suwaidi", position: "Accountant", department: "Finance", visaExp: days(500) } });
  await prisma.salary.createMany({
    data: [
      { tenantId: t, employeeId: e1.id, type: "MONTHLY", basic: 4500, allowances: 1200 },
      { tenantId: t, employeeId: e2.id, type: "PER_TRIP", basic: 0, allowances: 0, overtimeRate: 50 },
      { tenantId: t, employeeId: e3.id, type: "MONTHLY", basic: 9000, allowances: 2000 },
    ],
  });
  await prisma.payroll.create({ data: { tenantId: t, employeeId: e1.id, period: "2026-06", basic: 4500, allowances: 1200, netPay: 5700, status: "PAID", paidAt: days(-20), paymentMethod: "WPS" } });

  // Expenses
  const etFuel = await prisma.expenseType.create({ data: { tenantId: t, name: "Fuel", category: "VEHICLE" } });
  const etMaint = await prisma.expenseType.create({ data: { tenantId: t, name: "Maintenance", category: "VEHICLE", requiresApproval: true } });
  const etSalary = await prisma.expenseType.create({ data: { tenantId: t, name: "Salaries", category: "HR" } });
  await prisma.expenseType.create({ data: { tenantId: t, name: "Rent", category: "ADMINISTRATIVE" } });
  await prisma.expense.createMany({
    data: [
      { tenantId: t, expenseTypeId: etFuel.id, date: days(-2), amount: 170, vendor: "ENOC", description: "Fuel — DXB A-12345", vehicleId: v1.id, status: "PAID" },
      { tenantId: t, expenseTypeId: etMaint.id, date: days(-5), amount: 2500, vendor: "Emirates Motors", description: "Service — DXB C-90455", vehicleId: v3.id, status: "APPROVED" },
      { tenantId: t, expenseTypeId: etSalary.id, date: days(-20), amount: 5700, description: "Payroll 2026-06 — Ahmed Hassan", status: "PAID" },
    ],
  });

  // An overdue invoice
  await prisma.invoice.create({
    data: {
      tenantId: t, customerId: cust2.id, invoiceDate: days(-45), dueDate: days(-15),
      subtotal: 3600, taxPct: 5, total: 3780, amountPaid: 0, status: "OVERDUE",
      items: { create: [{ tenantId: t, description: "Corporate shuttle — May", qty: 4, unitPrice: 900, total: 3600 }] },
    },
  });

  // Users
  await prisma.user.createMany({
    data: [
      { tenantId: t, fullName: "Mekan", email: "admin@falcontours.example", role: "COMPANY_ADMIN" },
      { tenantId: t, fullName: "Fatima Al Suwaidi", email: "fatima@falcontours.example", role: "ACCOUNTANT" },
      { tenantId: t, fullName: "Ahmed Hassan", email: "ahmed@falcontours.example", role: "DRIVER", driverId: d1.id },
      { tenantId: co2.id, fullName: "Oasis Admin", email: "admin@oasis.example", role: "COMPANY_ADMIN" },
    ],
  });

  // Minimal data for tenant 2 to show isolation
  const c2city = await prisma.city.create({ data: { tenantId: co2.id, name: "Abu Dhabi", country: "UAE" } });
  await prisma.customer.create({ data: { tenantId: co2.id, name: "Emirates Palace Concierge", type: "CORPORATE" } });
  const c2type = await prisma.vehicleType.create({ data: { tenantId: co2.id, name: "4x4 Land Cruiser", capacity: 6 } });
  await prisma.vehicle.create({ data: { tenantId: co2.id, plateNumber: "AUH X-1001", vehicleTypeId: c2type.id, make: "Toyota", model: "Land Cruiser", baseCityId: c2city.id, registrationExp: days(300), status: "ACTIVE" } });

  await prisma.auditLog.create({ data: { tenantId: t, module: "system", action: "IMPORT", detail: "Demo data seeded", userName: "system" } });

  console.log("Seeded companies:", co1.name, "/", co2.name);
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
