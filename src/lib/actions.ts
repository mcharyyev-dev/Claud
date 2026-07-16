"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "./db";
import {
  createSession,
  destroySession,
  getSession,
  hashPassword,
  requireRole,
  requireUser,
  verifyPassword,
  Role,
} from "./auth";
import { dispatchBooking } from "@/core/smart-dispatch";
import { createDispatchRepository, loadBookingToDispatch } from "./dispatch-repo";

function str(formData: FormData, key: string): string {
  return (formData.get(key) as string | null)?.trim() ?? "";
}

function optional(formData: FormData, key: string): string | null {
  const value = str(formData, key);
  return value === "" ? null : value;
}

function num(formData: FormData, key: string, fallback = 0): number {
  const value = Number(str(formData, key));
  return Number.isFinite(value) ? value : fallback;
}

/** Company users act on their own company; the Super Admin has no tenant. */
function mustCompany(user: { companyId: string | null }): string {
  if (!user.companyId) throw new Error("This action requires a company account");
  return user.companyId;
}

// ---------- Auth ----------

export async function login(formData: FormData) {
  const email = str(formData, "email").toLowerCase();
  const password = str(formData, "password");
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || user.status !== "ACTIVE" || !verifyPassword(password, user.passwordHash)) {
    redirect("/login?error=1");
  }
  await createSession(user.id);
  redirect("/");
}

export async function logout() {
  await destroySession();
  redirect("/login");
}

// ---------- Bookings ----------

export async function createBooking(formData: FormData) {
  const user = await requireRole("ADMIN", "OPERATION");
  const companyId = mustCompany(user);

  const programId = str(formData, "programId");
  const program = await prisma.program.findFirst({
    where: { id: programId, companyId },
    select: { durationMinutes: true, basePrice: true, defaultVehicleTypeId: true },
  });
  if (!program) throw new Error("Unknown program");

  const vehicleTypeId = str(formData, "vehicleTypeId") || program.defaultVehicleTypeId;
  if (!vehicleTypeId) throw new Error("Vehicle type is required");

  const startsAt = new Date(str(formData, "startsAt"));
  const endsAt = new Date(startsAt.getTime() + program.durationMinutes * 60_000);

  const contractId = optional(formData, "contractId");
  // Contract rate overrides the program base price when one exists.
  let priceNet = program.basePrice;
  let vatRate = 5;
  if (contractId) {
    const contract = await prisma.contract.findFirst({
      where: { id: contractId, companyId },
      include: { rates: { where: { programId, vehicleTypeId } } },
    });
    if (!contract) throw new Error("Unknown contract");
    vatRate = contract.vatRate;
    if (contract.rates[0]) priceNet = contract.rates[0].rate;
  }

  const count = await prisma.booking.count({ where: { companyId } });
  const booking = await prisma.booking.create({
    data: {
      companyId,
      ref: `BK-${new Date().getFullYear()}-${String(count + 1).padStart(4, "0")}`,
      contractId,
      programId,
      vehicleTypeId,
      startsAt,
      endsAt,
      pax: num(formData, "pax", 1),
      pickupDistrictId: optional(formData, "pickupDistrictId"),
      pickupDetails: optional(formData, "pickupDetails"),
      guestName: optional(formData, "guestName"),
      guestPhone: optional(formData, "guestPhone"),
      requiredLanguages: str(formData, "requiredLanguages"),
      preferredLanguages: str(formData, "preferredLanguages"),
      priceNet,
      vatRate,
      status: "CONFIRMED",
      notes: optional(formData, "notes"),
    },
  });
  revalidatePath("/bookings");
  redirect(`/bookings/${booking.id}`);
}

export async function cancelBooking(formData: FormData) {
  const user = await requireRole("ADMIN", "OPERATION");
  const id = str(formData, "id");
  await prisma.booking.updateMany({
    where: { id, ...(user.companyId ? { companyId: user.companyId } : {}) },
    data: { status: "CANCELLED" },
  });
  await prisma.trip.updateMany({
    where: { bookingId: id, status: { in: ["ASSIGNED", "ACCEPTED"] } },
    data: { status: "CANCELLED" },
  });
  revalidatePath(`/bookings/${id}`);
  revalidatePath("/bookings");
  revalidatePath("/dispatch");
}

// ---------- Smart dispatch ----------

export async function autoDispatch(formData: FormData) {
  const user = await requireRole("ADMIN", "OPERATION");
  const companyId = mustCompany(user);
  const bookingId = str(formData, "bookingId");

  const booking = await loadBookingToDispatch(bookingId, companyId);
  if (!booking) throw new Error("Booking not found");

  const result = await dispatchBooking(booking, createDispatchRepository(companyId));

  revalidatePath(`/bookings/${bookingId}`);
  revalidatePath("/bookings");
  revalidatePath("/dispatch");
  if (!result.ok) {
    redirect(`/bookings/${bookingId}?dispatchError=${encodeURIComponent(result.failureReason ?? "Unknown")}`);
  }
  redirect(`/bookings/${bookingId}`);
}

// ---------- Trip lifecycle (driver / guide / operations) ----------

const TRIP_TRANSITIONS: Record<string, string[]> = {
  ASSIGNED: ["ACCEPTED", "CANCELLED"],
  ACCEPTED: ["STARTED", "CANCELLED"],
  STARTED: ["COMPLETED"],
};

export async function updateTripStatus(formData: FormData) {
  const user = await requireUser();
  const tripId = str(formData, "tripId");
  const next = str(formData, "status");

  const trip = await prisma.trip.findUnique({ where: { id: tripId }, include: { booking: true } });
  if (!trip) throw new Error("Trip not found");

  // Tenancy + ownership: staff may only touch their own assigned trips.
  const isCompanyStaff =
    user.role === "SUPER_ADMIN" ||
    (user.companyId === trip.companyId && (user.role === "ADMIN" || user.role === "OPERATION"));
  const isAssignee = trip.driverId === user.id || trip.guideId === user.id;
  if (!isCompanyStaff && !isAssignee) throw new Error("Not your trip");
  if (!TRIP_TRANSITIONS[trip.status]?.includes(next)) throw new Error(`Cannot go ${trip.status} → ${next}`);

  await prisma.trip.update({
    where: { id: tripId },
    data: {
      status: next,
      actualStart: next === "STARTED" ? new Date() : trip.actualStart,
      actualEnd: next === "COMPLETED" ? new Date() : trip.actualEnd,
    },
  });
  if (next === "STARTED" || next === "COMPLETED" || next === "CANCELLED") {
    await prisma.booking.update({
      where: { id: trip.bookingId },
      data: { status: next === "STARTED" ? "IN_PROGRESS" : next === "COMPLETED" ? "COMPLETED" : "CONFIRMED" },
    });
  }
  revalidatePath("/my-trips");
  revalidatePath("/my-tours");
  revalidatePath("/dispatch");
  revalidatePath(`/bookings/${trip.bookingId}`);
}

// ---------- Fleet ----------

export async function createVehicle(formData: FormData) {
  const user = await requireRole("ADMIN", "OPERATION");
  await prisma.vehicle.create({
    data: {
      companyId: mustCompany(user),
      vehicleTypeId: str(formData, "vehicleTypeId"),
      name: str(formData, "name"),
      plateNumber: str(formData, "plateNumber"),
      paxCapacity: num(formData, "paxCapacity") || null,
    },
  });
  revalidatePath("/fleet");
}

export async function setVehicleStatus(formData: FormData) {
  const user = await requireRole("ADMIN", "OPERATION");
  await prisma.vehicle.updateMany({
    where: { id: str(formData, "id"), ...(user.companyId ? { companyId: user.companyId } : {}) },
    data: { status: str(formData, "status") },
  });
  revalidatePath("/fleet");
}

// ---------- Programs ----------

export async function createProgram(formData: FormData) {
  const user = await requireRole("ADMIN", "OPERATION");
  await prisma.program.create({
    data: {
      companyId: mustCompany(user),
      name: str(formData, "name"),
      type: str(formData, "type") || "TOUR",
      description: optional(formData, "description"),
      durationMinutes: num(formData, "durationMinutes", 240),
      basePrice: num(formData, "basePrice"),
      requiresGuide: str(formData, "requiresGuide") === "on",
      defaultVehicleTypeId: optional(formData, "defaultVehicleTypeId"),
    },
  });
  revalidatePath("/programs");
}

// ---------- Contracts ----------

export async function createContract(formData: FormData) {
  const user = await requireRole("ADMIN", "ACCOUNTANT");
  await prisma.contract.create({
    data: {
      companyId: mustCompany(user),
      partyType: str(formData, "partyType") || "CUSTOMER",
      partyName: str(formData, "partyName"),
      partyTrn: optional(formData, "partyTrn"),
      contactEmail: optional(formData, "contactEmail"),
      contactPhone: optional(formData, "contactPhone"),
      startsOn: new Date(str(formData, "startsOn")),
      endsOn: new Date(str(formData, "endsOn")),
      vatRate: num(formData, "vatRate", 5),
    },
  });
  revalidatePath("/contracts");
}

export async function addContractRate(formData: FormData) {
  const user = await requireRole("ADMIN", "ACCOUNTANT");
  const companyId = mustCompany(user);
  const contractId = str(formData, "contractId");
  const owned = await prisma.contract.findFirst({ where: { id: contractId, companyId }, select: { id: true } });
  if (!owned) throw new Error("Unknown contract");
  await prisma.contractRate.create({
    data: {
      contractId,
      programId: str(formData, "programId"),
      vehicleTypeId: str(formData, "vehicleTypeId"),
      rate: num(formData, "rate"),
      rateBasis: str(formData, "rateBasis") || "PER_VEHICLE",
    },
  });
  revalidatePath("/contracts");
}

// ---------- Staff (company admin) ----------

export async function createStaff(formData: FormData) {
  const user = await requireRole("ADMIN");
  const companyId = mustCompany(user);
  const role = str(formData, "role") as Role;
  if (!["OPERATION", "ACCOUNTANT", "DRIVER", "GUIDE", "ADMIN"].includes(role)) {
    throw new Error("Invalid role");
  }
  await prisma.user.create({
    data: {
      companyId,
      role,
      email: str(formData, "email").toLowerCase(),
      passwordHash: hashPassword(str(formData, "password") || "changeme123"),
      fullName: str(formData, "fullName"),
      phone: optional(formData, "phone"),
      languages: str(formData, "languages") || "en",
      ...(role === "DRIVER"
        ? { driverProfile: { create: {
            licenseNo: str(formData, "licenseNo") || "TBD",
            licenseClasses: str(formData, "licenseClasses") || "LIGHT",
          } } }
        : {}),
      ...(role === "GUIDE" ? { guideProfile: { create: {} } } : {}),
      ...(role === "DRIVER" || role === "GUIDE"
        ? { shifts: { create: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startsAt: "06:00", endsAt: "23:00" })) } }
        : {}),
    },
  });
  revalidatePath("/staff");
}

// ---------- Finance (accountant) ----------

export async function recordPayment(formData: FormData) {
  const user = await requireRole("ADMIN", "ACCOUNTANT");
  const companyId = user.companyId;
  const invoiceId = str(formData, "invoiceId");
  const invoice = await prisma.invoice.findFirst({
    where: { id: invoiceId, ...(companyId ? { companyId } : {}) },
    include: { payments: true },
  });
  if (!invoice) throw new Error("Unknown invoice");

  const amount = num(formData, "amount");
  await prisma.payment.create({
    data: { invoiceId, amount, method: str(formData, "method") || "BANK_TRANSFER", reference: optional(formData, "reference") },
  });
  const paid = invoice.payments.reduce((s, p) => s + p.amount, 0) + amount;
  await prisma.invoice.update({
    where: { id: invoiceId },
    data: { status: paid >= invoice.totalGross ? "PAID" : "PARTIALLY_PAID" },
  });
  revalidatePath("/finance");
}

// ---------- Super Admin: company registration ----------

export async function registerCompany(formData: FormData) {
  const session = await getSession();
  if (!session || session.role !== "SUPER_ADMIN") throw new Error("Super Admin only");
  const company = await prisma.company.create({
    data: {
      name: str(formData, "name"),
      trn: optional(formData, "trn"),
      tradeLicenseNo: optional(formData, "tradeLicenseNo"),
      status: "ACTIVE",
    },
  });
  await prisma.user.create({
    data: {
      companyId: company.id,
      role: "ADMIN",
      email: str(formData, "adminEmail").toLowerCase(),
      passwordHash: hashPassword(str(formData, "adminPassword") || "changeme123"),
      fullName: str(formData, "adminName"),
    },
  });
  revalidatePath("/admin");
}
