/**
 * Prisma-backed implementation of the DispatchRepository port from
 * src/core/smart-dispatch.ts — this is where the dispatch engine meets the
 * application database.
 */

import { prisma } from "./db";
import {
  BookingToDispatch,
  ConflictError,
  DispatchAssignment,
  DispatchRepository,
  StaffCandidate,
  TimeWindow,
  TripNotification,
  TURNAROUND_MINUTES,
  VehicleCandidate,
} from "@/core/smart-dispatch";

/** Trip statuses that occupy a vehicle/driver/guide on the calendar. */
const ACTIVE_TRIP_STATUSES = ["ASSIGNED", "ACCEPTED", "STARTED"];

const csv = (s: string): string[] => s.split(",").map((x) => x.trim()).filter(Boolean);

function sameLocalDay(a: Date, b: Date, timezone: string): boolean {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, dateStyle: "short" });
  return fmt.format(a) === fmt.format(b);
}

function hoursBetween(w: TimeWindow): number {
  return (w.end.getTime() - w.start.getTime()) / 3_600_000;
}

export async function loadBookingToDispatch(bookingId: string, companyId: string): Promise<BookingToDispatch | null> {
  const b = await prisma.booking.findFirst({
    where: { id: bookingId, companyId },
    include: {
      program: { include: { stops: { orderBy: { seq: "asc" } } } },
      vehicleType: true,
      pickupDistrict: true,
    },
  });
  if (!b) return null;
  return {
    id: b.id,
    companyId: b.companyId,
    ref: b.ref,
    programId: b.programId,
    programName: b.program.name,
    requiresGuide: b.program.requiresGuide,
    vehicleTypeId: b.vehicleTypeId,
    requiredLicenseClass: b.vehicleType.licenseClass,
    window: { start: b.startsAt, end: b.endsAt },
    pax: b.pax,
    pickupDistrictId: b.pickupDistrictId,
    pickupCoords:
      b.pickupDistrict?.lat != null && b.pickupDistrict?.lng != null
        ? { lat: b.pickupDistrict.lat, lng: b.pickupDistrict.lng }
        : null,
    pickupDetails: b.pickupDetails,
    requiredLanguages: csv(b.requiredLanguages),
    preferredLanguages: csv(b.preferredLanguages),
    itinerary: b.program.stops.map((s) => ({ seq: s.seq, title: s.title, offsetMinutes: s.offsetMinutes })),
  };
}

export function createDispatchRepository(companyId: string): DispatchRepository {
  return {
    async loadVehicleCandidates(b: BookingToDispatch): Promise<VehicleCandidate[]> {
      const timezone = await companyTz(companyId);
      const vehicles = await prisma.vehicle.findMany({
        where: { companyId, vehicleTypeId: b.vehicleTypeId, status: "ACTIVE" },
        include: {
          type: true,
          trips: {
            where: { status: { in: ACTIVE_TRIP_STATUSES } },
            select: { plannedStart: true, plannedEnd: true },
          },
        },
      });
      return vehicles.map((v) => {
        const scheduled = v.trips.map((t) => ({ start: t.plannedStart, end: t.plannedEnd }));
        return {
          id: v.id,
          name: v.name,
          plateNumber: v.plateNumber,
          vehicleTypeId: v.vehicleTypeId,
          paxCapacity: v.paxCapacity ?? v.type.paxCapacity,
          scheduledTrips: scheduled,
          maintenanceWindows: [], // MAINTENANCE vehicles are excluded outright
          lastKnownCoords: null,
          hoursBookedToday: scheduled
            .filter((w) => sameLocalDay(w.start, b.window.start, timezone))
            .reduce((s, w) => s + hoursBetween(w), 0),
        };
      });
    },

    loadDriverCandidates: (b) => loadStaff(companyId, "DRIVER", b.window.start),
    loadGuideCandidates: (b) => loadStaff(companyId, "GUIDE", b.window.start),

    async commitAssignment(a: DispatchAssignment, window: TimeWindow) {
      // SQLite serializes writers, and the interactive transaction lets us
      // re-check for a conflicting trip that appeared after candidate loading.
      return prisma.$transaction(async (tx) => {
        const pad = TURNAROUND_MINUTES * 60_000;
        const clash = await tx.trip.findFirst({
          where: {
            status: { in: ACTIVE_TRIP_STATUSES },
            plannedStart: { lt: new Date(window.end.getTime() + pad) },
            plannedEnd: { gt: new Date(window.start.getTime() - pad) },
            OR: [
              { vehicleId: a.vehicleId },
              { driverId: a.driverId },
              ...(a.guideId ? [{ guideId: a.guideId }] : []),
            ],
          },
          select: { id: true },
        });
        if (clash) throw new ConflictError(`Resource already booked (trip ${clash.id})`);

        const trip = await tx.trip.create({
          data: {
            companyId,
            bookingId: a.bookingId,
            vehicleId: a.vehicleId,
            driverId: a.driverId,
            guideId: a.guideId,
            plannedStart: window.start,
            plannedEnd: window.end,
            status: "ASSIGNED",
            dispatchScore: a.score,
            dispatchMode: "AUTO",
          },
        });
        await tx.booking.update({
          where: { id: a.bookingId },
          data: { status: "DISPATCHED" },
        });
        return { tripId: trip.id };
      });
    },

    async enqueueNotifications(notifications: TripNotification[]) {
      for (const n of notifications) {
        await prisma.notification.create({
          data: {
            userId: n.recipientUserId,
            tripId: n.payload.tripId,
            title: n.title,
            payload: JSON.stringify(n.payload),
            status: "SENT",
          },
        });
      }
    },

    companyTimezone: () => companyTz(companyId),
  };
}

async function companyTz(companyId: string): Promise<string> {
  const company = await prisma.company.findUnique({ where: { id: companyId }, select: { timezone: true } });
  return company?.timezone ?? "Asia/Dubai";
}

async function loadStaff(companyId: string, role: "DRIVER" | "GUIDE", refDay: Date): Promise<StaffCandidate[]> {
  const timezone = await companyTz(companyId);
  const users = await prisma.user.findMany({
    where: { companyId, role, status: "ACTIVE" },
    include: {
      driverProfile: true,
      guideProfile: true,
      shifts: true,
      timeOff: true,
      driverTrips: { where: { status: { in: ACTIVE_TRIP_STATUSES } }, select: { plannedStart: true, plannedEnd: true } },
      guideTrips: { where: { status: { in: ACTIVE_TRIP_STATUSES } }, select: { plannedStart: true, plannedEnd: true } },
    },
  });
  return users.map((u) => {
    const trips = role === "DRIVER" ? u.driverTrips : u.guideTrips;
    const scheduled = trips.map((t) => ({ start: t.plannedStart, end: t.plannedEnd }));
    return {
      userId: u.id,
      fullName: u.fullName,
      phone: u.phone,
      languages: csv(u.languages),
      rating: (role === "DRIVER" ? u.driverProfile?.rating : u.guideProfile?.rating) ?? 5,
      licenseClasses: csv(u.driverProfile?.licenseClasses ?? ""),
      shifts: u.shifts.map((s) => ({ weekday: s.weekday, startsAt: s.startsAt, endsAt: s.endsAt })),
      timeOff: u.timeOff.map((t) => ({ start: t.startsAt, end: t.endsAt })),
      scheduledTrips: scheduled,
      tripsAssignedToday: scheduled.filter((w) => sameLocalDay(w.start, refDay, timezone)).length,
      lastDropoffCoords: null,
    };
  });
}
