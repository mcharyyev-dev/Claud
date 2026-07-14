"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "./db";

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

// ---------- Customers ----------

export async function createCustomer(formData: FormData) {
  const customer = await prisma.customer.create({
    data: {
      name: str(formData, "name"),
      type: str(formData, "type") || "INDIVIDUAL",
      email: optional(formData, "email"),
      phone: optional(formData, "phone"),
      country: optional(formData, "country"),
      notes: optional(formData, "notes"),
    },
  });
  revalidatePath("/customers");
  redirect(`/customers/${customer.id}`);
}

export async function addCommunication(formData: FormData) {
  const customerId = num(formData, "customerId");
  const bookingId = num(formData, "bookingId");
  await prisma.communication.create({
    data: {
      customerId,
      bookingId: bookingId > 0 ? bookingId : null,
      channel: str(formData, "channel") || "PHONE",
      direction: str(formData, "direction") || "OUTBOUND",
      summary: str(formData, "summary"),
    },
  });
  revalidatePath(`/customers/${customerId}`);
  if (bookingId > 0) revalidatePath(`/bookings/${bookingId}`);
}

// ---------- Bookings ----------

async function nextBookingRef(): Promise<string> {
  const count = await prisma.booking.count();
  const year = new Date().getFullYear();
  return `BK-${year}-${String(count + 1).padStart(4, "0")}`;
}

export async function createBooking(formData: FormData) {
  const startDate = new Date(str(formData, "startDate"));
  const endRaw = str(formData, "endDate");
  const booking = await prisma.booking.create({
    data: {
      ref: await nextBookingRef(),
      customerId: num(formData, "customerId"),
      tourId: num(formData, "tourId"),
      startDate,
      endDate: endRaw ? new Date(endRaw) : null,
      pax: num(formData, "pax", 1),
      totalPrice: num(formData, "totalPrice"),
      currency: str(formData, "currency") || "USD",
      status: str(formData, "status") || "INQUIRY",
      notes: optional(formData, "notes"),
    },
  });
  revalidatePath("/bookings");
  revalidatePath("/");
  redirect(`/bookings/${booking.id}`);
}

export async function updateBookingStatus(formData: FormData) {
  const id = num(formData, "id");
  await prisma.booking.update({
    where: { id },
    data: { status: str(formData, "status") },
  });
  revalidatePath(`/bookings/${id}`);
  revalidatePath("/bookings");
  revalidatePath("/");
}

export async function assignBookingResources(formData: FormData) {
  const id = num(formData, "id");
  const vehicleId = num(formData, "vehicleId");
  const driverId = num(formData, "driverId");
  await prisma.booking.update({
    where: { id },
    data: {
      vehicleId: vehicleId > 0 ? vehicleId : null,
      driverId: driverId > 0 ? driverId : null,
    },
  });
  revalidatePath(`/bookings/${id}`);
}

export async function addPayment(formData: FormData) {
  const bookingId = num(formData, "bookingId");
  await prisma.payment.create({
    data: {
      bookingId,
      amount: num(formData, "amount"),
      method: str(formData, "method") || "CASH",
      note: optional(formData, "note"),
    },
  });
  revalidatePath(`/bookings/${bookingId}`);
  revalidatePath("/");
}

// ---------- Catalog & fleet ----------

export async function createTour(formData: FormData) {
  await prisma.tour.create({
    data: {
      name: str(formData, "name"),
      type: str(formData, "type") || "TOUR",
      description: optional(formData, "description"),
      durationDays: num(formData, "durationDays", 1),
      basePrice: num(formData, "basePrice"),
      capacity: num(formData, "capacity"),
    },
  });
  revalidatePath("/tours");
}

export async function createVehicle(formData: FormData) {
  await prisma.vehicle.create({
    data: {
      name: str(formData, "name"),
      plateNumber: optional(formData, "plateNumber"),
      type: str(formData, "type") || "BUS",
      seats: num(formData, "seats"),
    },
  });
  revalidatePath("/fleet");
}

export async function createDriver(formData: FormData) {
  await prisma.driver.create({
    data: {
      name: str(formData, "name"),
      phone: optional(formData, "phone"),
      licenseNo: optional(formData, "licenseNo"),
    },
  });
  revalidatePath("/fleet");
}
