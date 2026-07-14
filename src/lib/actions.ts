"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "./db";
import { ACTIVE_TRIP_STATUSES } from "./constants";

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
  revalidatePath("/dashboard");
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
  revalidatePath("/dashboard");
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
  revalidatePath("/dashboard");
}

// ---------- Public website ----------

// Booking requests from the public site land in the CRM as INQUIRY bookings.
export async function submitBookingRequest(formData: FormData) {
  const name = str(formData, "name");
  const email = optional(formData, "email");
  const phone = optional(formData, "phone");
  const tourId = num(formData, "tourId");
  const dateRaw = str(formData, "date");
  const pax = num(formData, "pax", 1);
  const message = optional(formData, "message");

  let customer = email
    ? await prisma.customer.findFirst({ where: { email } })
    : null;
  if (!customer) {
    customer = await prisma.customer.create({
      data: {
        name,
        email,
        phone,
        notes: "Created from a website booking request.",
      },
    });
  }

  const tour = await prisma.tour.findUnique({ where: { id: tourId } });
  const booking = await prisma.booking.create({
    data: {
      ref: await nextBookingRef(),
      customerId: customer.id,
      tourId,
      startDate: dateRaw ? new Date(dateRaw) : new Date(),
      pax,
      totalPrice: (tour?.basePrice ?? 0) * pax,
      status: "INQUIRY",
      notes: message,
    },
  });
  await prisma.communication.create({
    data: {
      customerId: customer.id,
      bookingId: booking.id,
      channel: "EMAIL",
      direction: "INBOUND",
      summary: `Website booking request for ${tour?.name ?? "a tour"} (${pax} pax)${
        message ? ` — "${message}"` : ""
      }`,
    },
  });

  revalidatePath("/bookings");
  revalidatePath("/customers");
  revalidatePath("/dashboard");
  redirect("/?sent=1#book");
}

// ---------- Dispatch ----------

// Trips without an explicit end time block their resources for this long.
const TRIP_DEFAULT_DURATION_MS = 2 * 60 * 60 * 1000;

function tripWindow(trip: { scheduledAt: Date; endAt: Date | null }): [number, number] {
  const start = trip.scheduledAt.getTime();
  return [start, trip.endAt ? trip.endAt.getTime() : start + TRIP_DEFAULT_DURATION_MS];
}

async function nextTripRef(): Promise<string> {
  const count = await prisma.trip.count();
  const year = new Date().getFullYear();
  return `TR-${year}-${String(count + 1).padStart(4, "0")}`;
}

async function findAssignmentConflict(
  tripId: number | null,
  vehicleId: number | null,
  driverId: number | null,
  start: number,
  end: number
): Promise<string | null> {
  const resourceFilters = [
    ...(vehicleId ? [{ vehicleId }] : []),
    ...(driverId ? [{ driverId }] : []),
  ];
  if (resourceFilters.length === 0) return null;

  const candidates = await prisma.trip.findMany({
    where: {
      ...(tripId ? { id: { not: tripId } } : {}),
      status: { in: [...ACTIVE_TRIP_STATUSES] },
      OR: resourceFilters,
    },
    include: { vehicle: true, driver: true },
  });

  for (const other of candidates) {
    const [otherStart, otherEnd] = tripWindow(other);
    if (otherStart < end && otherEnd > start) {
      const resource =
        vehicleId && other.vehicleId === vehicleId
          ? `Vehicle "${other.vehicle?.name}"`
          : `Driver "${other.driver?.name}"`;
      return `${resource} is already booked on trip ${other.ref} (${other.title}) in that time window.`;
    }
  }
  return null;
}

function dispatchUrl(date: string, error?: string): string {
  return `/dispatch?date=${date}${error ? `&error=${encodeURIComponent(error)}` : ""}`;
}

export async function createTrip(formData: FormData) {
  const scheduledRaw = str(formData, "scheduledAt");
  const endRaw = str(formData, "endAt");
  const scheduledAt = new Date(scheduledRaw);
  const endAt = endRaw ? new Date(endRaw) : null;
  const vehicleId = num(formData, "vehicleId");
  const driverId = num(formData, "driverId");
  const bookingId = num(formData, "bookingId");
  const redirectTo = optional(formData, "redirectTo");
  const boardDate = scheduledRaw.slice(0, 10);

  const conflict = await findAssignmentConflict(
    null,
    vehicleId > 0 ? vehicleId : null,
    driverId > 0 ? driverId : null,
    ...tripWindow({ scheduledAt, endAt })
  );
  if (conflict) redirect(dispatchUrl(boardDate, conflict));

  await prisma.trip.create({
    data: {
      ref: await nextTripRef(),
      bookingId: bookingId > 0 ? bookingId : null,
      title: str(formData, "title"),
      pickup: str(formData, "pickup"),
      dropoff: optional(formData, "dropoff"),
      scheduledAt,
      endAt,
      pax: num(formData, "pax", 1),
      vehicleId: vehicleId > 0 ? vehicleId : null,
      driverId: driverId > 0 ? driverId : null,
      status: vehicleId > 0 || driverId > 0 ? "ASSIGNED" : "UNASSIGNED",
      notes: optional(formData, "notes"),
    },
  });
  revalidatePath("/dispatch");
  if (bookingId > 0) revalidatePath(`/bookings/${bookingId}`);
  redirect(redirectTo ?? dispatchUrl(boardDate));
}

export async function assignTrip(formData: FormData) {
  const id = num(formData, "id");
  const vehicleId = num(formData, "vehicleId");
  const driverId = num(formData, "driverId");
  const boardDate = str(formData, "date");

  const trip = await prisma.trip.findUniqueOrThrow({ where: { id } });
  const conflict = await findAssignmentConflict(
    id,
    vehicleId > 0 ? vehicleId : null,
    driverId > 0 ? driverId : null,
    ...tripWindow(trip)
  );
  if (conflict) redirect(dispatchUrl(boardDate, conflict));

  const hasResources = vehicleId > 0 || driverId > 0;
  await prisma.trip.update({
    where: { id },
    data: {
      vehicleId: vehicleId > 0 ? vehicleId : null,
      driverId: driverId > 0 ? driverId : null,
      status:
        trip.status === "UNASSIGNED" && hasResources
          ? "ASSIGNED"
          : trip.status === "ASSIGNED" && !hasResources
            ? "UNASSIGNED"
            : trip.status,
    },
  });
  revalidatePath("/dispatch");
  if (trip.bookingId) revalidatePath(`/bookings/${trip.bookingId}`);
  redirect(dispatchUrl(boardDate));
}

// Free a resource when its trip ends, unless it is still out on another trip.
// Only flips ON_TRIP back to AVAILABLE — never touches MAINTENANCE / OFF_DUTY.
async function releaseTripResources(trip: { id: number; vehicleId: number | null; driverId: number | null }) {
  const onRoad = { status: { in: ["DISPATCHED", "EN_ROUTE"] }, id: { not: trip.id } };
  if (trip.vehicleId) {
    const busy = await prisma.trip.count({ where: { ...onRoad, vehicleId: trip.vehicleId } });
    if (busy === 0) {
      await prisma.vehicle.updateMany({
        where: { id: trip.vehicleId, status: "ON_TRIP" },
        data: { status: "AVAILABLE" },
      });
    }
  }
  if (trip.driverId) {
    const busy = await prisma.trip.count({ where: { ...onRoad, driverId: trip.driverId } });
    if (busy === 0) {
      await prisma.driver.updateMany({
        where: { id: trip.driverId, status: "ON_TRIP" },
        data: { status: "AVAILABLE" },
      });
    }
  }
}

export async function updateTripStatus(formData: FormData) {
  const id = num(formData, "id");
  const status = str(formData, "status");
  const boardDate = str(formData, "date");

  const trip = await prisma.trip.findUniqueOrThrow({ where: { id } });

  if ((status === "DISPATCHED" || status === "EN_ROUTE") && !trip.vehicleId && !trip.driverId) {
    redirect(dispatchUrl(boardDate, `Assign a vehicle or driver to ${trip.ref} before dispatching it.`));
  }

  await prisma.trip.update({
    where: { id },
    data: {
      status,
      dispatchedAt:
        (status === "DISPATCHED" || status === "EN_ROUTE") && !trip.dispatchedAt
          ? new Date()
          : trip.dispatchedAt,
      completedAt: status === "COMPLETED" ? new Date() : trip.completedAt,
    },
  });

  if (status === "DISPATCHED" || status === "EN_ROUTE") {
    if (trip.vehicleId) {
      await prisma.vehicle.update({ where: { id: trip.vehicleId }, data: { status: "ON_TRIP" } });
    }
    if (trip.driverId) {
      await prisma.driver.update({ where: { id: trip.driverId }, data: { status: "ON_TRIP" } });
    }
  } else if (status === "COMPLETED" || status === "CANCELLED") {
    await releaseTripResources(trip);
  }

  revalidatePath("/dispatch");
  revalidatePath("/fleet");
  if (trip.bookingId) revalidatePath(`/bookings/${trip.bookingId}`);
  redirect(dispatchUrl(boardDate));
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
