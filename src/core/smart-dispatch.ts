/**
 * Smart Automated Dispatch System
 * ===============================
 *
 * Assigns a Vehicle + Driver (+ Tour Guide when the program requires one) to
 * a confirmed booking, then produces the notification payloads pushed to the
 * assigned staff.
 *
 * Pipeline:
 *
 *   booking ──► HARD FILTERS ──► SCORING ──► BEST COMBO ──► ATOMIC ASSIGN ──► NOTIFY
 *
 *   Hard filters (eliminate):            Scoring (rank survivors):
 *   • vehicle type + capacity            • language match (required/preferred)
 *   • vehicle not in maintenance         • proximity of last drop-off to pickup
 *   • no overlapping trip (± buffer)     • workload fairness (fewest trips today)
 *   • driver license class               • staff rating
 *   • driver/guide on shift              • vehicle utilization balancing
 *   • not on time off
 *   • required languages (hard)
 *
 * Concurrency: the final assignment re-checks overlaps inside one DB
 * transaction with row locks, so two dispatch runs can never double-book the
 * same driver or vehicle. All queries run inside the tenant context
 * (see tenant-middleware.ts), so a dispatcher can only ever see and assign
 * its own company's resources.
 */

// ---------------------------------------------------------------------------
// Domain types (mirror of db/schema.sql)
// ---------------------------------------------------------------------------

export interface TimeWindow {
  start: Date;
  end: Date;
}

export interface BookingToDispatch {
  id: string;
  companyId: string;
  ref: string;
  programId: string;
  programName: string;
  requiresGuide: boolean;
  vehicleTypeId: string;
  requiredLicenseClass: string;
  window: TimeWindow;
  pax: number;
  pickupDistrictId: string | null;
  pickupCoords: { lat: number; lng: number } | null;
  pickupDetails: string | null;
  requiredLanguages: string[]; // hard requirement — must ALL be spoken
  preferredLanguages: string[]; // soft — scored, not eliminating
  itinerary: Array<{ seq: number; title: string; offsetMinutes: number }>;
}

export interface VehicleCandidate {
  id: string;
  name: string;
  plateNumber: string;
  vehicleTypeId: string;
  paxCapacity: number;
  /** Trips already on the calendar (non-cancelled), for overlap checks. */
  scheduledTrips: TimeWindow[];
  maintenanceWindows: TimeWindow[];
  /** Where the vehicle ends its previous trip before this window, if known. */
  lastKnownCoords: { lat: number; lng: number } | null;
  hoursBookedToday: number;
}

export interface StaffCandidate {
  userId: string;
  fullName: string;
  phone: string | null;
  languages: string[];
  rating: number; // 0..5
  licenseClasses: string[]; // drivers only
  /** Weekly shift pattern: weekday 0-6 (Sunday=0), local times "HH:MM". */
  shifts: Array<{ weekday: number; startsAt: string; endsAt: string }>;
  timeOff: TimeWindow[];
  scheduledTrips: TimeWindow[];
  tripsAssignedToday: number;
  lastDropoffCoords: { lat: number; lng: number } | null;
}

export interface DispatchAssignment {
  bookingId: string;
  vehicleId: string;
  driverId: string;
  guideId: string | null;
  score: number;
  breakdown: Record<string, number>;
}

export interface TripNotification {
  recipientUserId: string;
  recipientRole: "DRIVER" | "GUIDE";
  channel: "PUSH";
  title: string;
  payload: {
    tripId: string;
    bookingRef: string;
    program: string;
    plannedStart: string; // ISO 8601, Asia/Dubai wall-clock communicated in title
    plannedEnd: string;
    pickup: { districtId: string | null; details: string | null };
    pax: number;
    vehicle: { name: string; plateNumber: string };
    itinerary: Array<{ seq: number; title: string; offsetMinutes: number }>;
    /** Driver sees guide contact and vice versa, for coordination. */
    counterpart: { name: string; phone: string | null } | null;
  };
}

export interface DispatchResult {
  ok: boolean;
  assignment?: DispatchAssignment;
  notifications?: TripNotification[];
  /** When no combo survives the hard filters — operations must intervene. */
  failureReason?: string;
}

// ---------------------------------------------------------------------------
// Tunable weights — per-company overrides can be loaded from settings.
// ---------------------------------------------------------------------------

export interface DispatchWeights {
  languagePreferred: number; // per preferred language spoken
  proximityMax: number; // full points when already at the pickup
  proximityDecayKm: number; // score halves every N km
  fairness: number; // full points for staff with 0 trips today
  rating: number; // scaled by rating/5
  vehicleBalance: number; // favor least-utilized vehicle today
}

export const DEFAULT_WEIGHTS: DispatchWeights = {
  languagePreferred: 15,
  proximityMax: 30,
  proximityDecayKm: 8,
  fairness: 20,
  rating: 10,
  vehicleBalance: 10,
};

/** Turnaround buffer between consecutive trips for the same asset/person. */
export const TURNAROUND_MINUTES = 45;

// ---------------------------------------------------------------------------
// Hard filters
// ---------------------------------------------------------------------------

const MS_PER_MIN = 60_000;

export function overlaps(a: TimeWindow, b: TimeWindow, bufferMinutes = 0): boolean {
  const pad = bufferMinutes * MS_PER_MIN;
  return a.start.getTime() < b.end.getTime() + pad &&
         b.start.getTime() < a.end.getTime() + pad;
}

export function vehicleIsEligible(v: VehicleCandidate, b: BookingToDispatch): boolean {
  if (v.vehicleTypeId !== b.vehicleTypeId) return false;
  if (v.paxCapacity < b.pax) return false;
  if (v.maintenanceWindows.some((w) => overlaps(w, b.window))) return false;
  if (v.scheduledTrips.some((w) => overlaps(w, b.window, TURNAROUND_MINUTES))) return false;
  return true;
}

/** Is the staff member's weekly shift pattern covering the whole window? */
export function isOnShift(staff: StaffCandidate, window: TimeWindow, timezone = "Asia/Dubai"): boolean {
  // Compare in the company's local timezone — shifts are wall-clock times.
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false,
  });
  const local = (d: Date) => {
    const parts = fmt.formatToParts(d);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
    const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    return { weekday: weekdays.indexOf(get("weekday")), hhmm: `${get("hour")}:${get("minute")}` };
  };
  const s = local(window.start);
  const e = local(window.end);
  const covered = (day: number, from: string, to: string) =>
    staff.shifts.some((sh) => sh.weekday === day && sh.startsAt <= from && sh.endsAt >= to);
  if (s.weekday === e.weekday) return covered(s.weekday, s.hhmm, e.hhmm);
  // Trip crosses midnight: both local days must be covered at the edges.
  return covered(s.weekday, s.hhmm, "23:59") && covered(e.weekday, "00:00", e.hhmm);
}

export function staffIsEligible(
  staff: StaffCandidate,
  b: BookingToDispatch,
  opts: { kind: "DRIVER" | "GUIDE"; timezone?: string },
): boolean {
  if (opts.kind === "DRIVER" && !staff.licenseClasses.includes(b.requiredLicenseClass)) return false;
  if (!b.requiredLanguages.every((l) => staff.languages.includes(l))) return false;
  if (staff.timeOff.some((w) => overlaps(w, b.window))) return false;
  if (staff.scheduledTrips.some((w) => overlaps(w, b.window, TURNAROUND_MINUTES))) return false;
  if (!isOnShift(staff, b.window, opts.timezone)) return false;
  return true;
}

// ---------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------

export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function proximityScore(
  from: { lat: number; lng: number } | null,
  to: { lat: number; lng: number } | null,
  w: DispatchWeights,
): number {
  if (!from || !to) return w.proximityMax / 2; // unknown position: neutral
  const km = haversineKm(from, to);
  return w.proximityMax * Math.pow(0.5, km / w.proximityDecayKm);
}

export function scoreStaff(
  staff: StaffCandidate,
  b: BookingToDispatch,
  w: DispatchWeights = DEFAULT_WEIGHTS,
): { score: number; breakdown: Record<string, number> } {
  const breakdown: Record<string, number> = {};

  breakdown.language =
    b.preferredLanguages.filter((l) => staff.languages.includes(l)).length * w.languagePreferred;

  breakdown.proximity = proximityScore(staff.lastDropoffCoords, b.pickupCoords, w);

  // Fairness: full points at 0 trips today, decaying linearly to 0 at 5+.
  breakdown.fairness = w.fairness * Math.max(0, 1 - staff.tripsAssignedToday / 5);

  breakdown.rating = w.rating * (staff.rating / 5);

  const score = Object.values(breakdown).reduce((s, v) => s + v, 0);
  return { score: Math.round(score * 100) / 100, breakdown };
}

export function scoreVehicle(
  v: VehicleCandidate,
  b: BookingToDispatch,
  w: DispatchWeights = DEFAULT_WEIGHTS,
): { score: number; breakdown: Record<string, number> } {
  const breakdown: Record<string, number> = {};
  breakdown.proximity = proximityScore(v.lastKnownCoords, b.pickupCoords, w);
  // Spread wear across the fleet: favor the least-utilized vehicle (12h day).
  breakdown.balance = w.vehicleBalance * Math.max(0, 1 - v.hoursBookedToday / 12);
  const score = Object.values(breakdown).reduce((s, v2) => s + v2, 0);
  return { score: Math.round(score * 100) / 100, breakdown };
}

// ---------------------------------------------------------------------------
// Core algorithm
// ---------------------------------------------------------------------------

export interface DispatchRepository {
  /** All queries run tenant-scoped (companyId injected by the ORM guard). */
  loadVehicleCandidates(b: BookingToDispatch): Promise<VehicleCandidate[]>;
  loadDriverCandidates(b: BookingToDispatch): Promise<StaffCandidate[]>;
  loadGuideCandidates(b: BookingToDispatch): Promise<StaffCandidate[]>;
  /**
   * Atomically create the trip and pin the resources:
   * inside ONE transaction, SELECT … FOR UPDATE the chosen vehicle/driver/
   * guide rows, re-verify no overlapping trip appeared since candidate
   * loading, INSERT the trip, and update booking status → DISPATCHED.
   * Must throw ConflictError if the re-check fails.
   */
  commitAssignment(a: DispatchAssignment, window: TimeWindow): Promise<{ tripId: string }>;
  enqueueNotifications(n: TripNotification[]): Promise<void>;
  companyTimezone(): Promise<string>;
}

export class ConflictError extends Error {}

const MAX_RETRIES = 3;

export async function dispatchBooking(
  booking: BookingToDispatch,
  repo: DispatchRepository,
  weights: DispatchWeights = DEFAULT_WEIGHTS,
): Promise<DispatchResult> {
  const timezone = await repo.companyTimezone();

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    // 1. Load & hard-filter candidates ------------------------------------
    const [vehicles, drivers, guides] = await Promise.all([
      repo.loadVehicleCandidates(booking),
      repo.loadDriverCandidates(booking),
      booking.requiresGuide ? repo.loadGuideCandidates(booking) : Promise.resolve([]),
    ]);

    const eligibleVehicles = vehicles.filter((v) => vehicleIsEligible(v, booking));
    const eligibleDrivers = drivers.filter((d) =>
      staffIsEligible(d, booking, { kind: "DRIVER", timezone }));
    const eligibleGuides = booking.requiresGuide
      ? guides.filter((g) => staffIsEligible(g, booking, { kind: "GUIDE", timezone }))
      : [];

    if (eligibleVehicles.length === 0)
      return { ok: false, failureReason: `No available ${bookingTypeLabel(booking)} vehicle for ${booking.window.start.toISOString()}` };
    if (eligibleDrivers.length === 0)
      return { ok: false, failureReason: "No eligible driver (shift/license/language/overlap)" };
    if (booking.requiresGuide && eligibleGuides.length === 0)
      return { ok: false, failureReason: "Program requires a guide but none is available" };

    // 2. Score & pick the best combination --------------------------------
    // Vehicle and staff scores are independent, so the best combo is simply
    // the top-scored member of each pool — no need for a cross product.
    const bestVehicle = pickBest(eligibleVehicles, (v) => scoreVehicle(v, booking, weights));
    const bestDriver = pickBest(eligibleDrivers, (s) => scoreStaff(s, booking, weights));
    const bestGuide = booking.requiresGuide
      ? pickBest(eligibleGuides, (s) => scoreStaff(s, booking, weights))
      : null;

    const assignment: DispatchAssignment = {
      bookingId: booking.id,
      vehicleId: bestVehicle.item.id,
      driverId: bestDriver.item.userId,
      guideId: bestGuide ? bestGuide.item.userId : null,
      score: bestVehicle.score + bestDriver.score + (bestGuide?.score ?? 0),
      breakdown: {
        ...prefix("vehicle.", bestVehicle.breakdown),
        ...prefix("driver.", bestDriver.breakdown),
        ...(bestGuide ? prefix("guide.", bestGuide.breakdown) : {}),
      },
    };

    // 3. Atomic commit (row locks + overlap re-check) ----------------------
    let tripId: string;
    try {
      ({ tripId } = await repo.commitAssignment(assignment, booking.window));
    } catch (err) {
      if (err instanceof ConflictError && attempt < MAX_RETRIES) {
        continue; // someone grabbed the resource mid-flight — re-plan
      }
      throw err;
    }

    // 4. Notify the assigned driver & guide --------------------------------
    const notifications = buildNotifications(tripId, booking, bestVehicle.item, bestDriver.item, bestGuide?.item ?? null);
    await repo.enqueueNotifications(notifications);

    return { ok: true, assignment, notifications };
  }

  return { ok: false, failureReason: "Dispatch conflict retries exhausted — assign manually" };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function pickBest<T>(
  items: T[],
  scorer: (item: T) => { score: number; breakdown: Record<string, number> },
): { item: T; score: number; breakdown: Record<string, number> } {
  let best: { item: T; score: number; breakdown: Record<string, number> } | null = null;
  for (const item of items) {
    const { score, breakdown } = scorer(item);
    if (!best || score > best.score) best = { item, score, breakdown };
  }
  // items is guaranteed non-empty by the callers' eligibility checks
  return best as NonNullable<typeof best>;
}

function prefix(p: string, obj: Record<string, number>): Record<string, number> {
  return Object.fromEntries(Object.entries(obj).map(([k, v]) => [p + k, v]));
}

function bookingTypeLabel(b: BookingToDispatch): string {
  return b.vehicleTypeId; // resolved to the human name at the API layer
}

export function buildNotifications(
  tripId: string,
  b: BookingToDispatch,
  vehicle: VehicleCandidate,
  driver: StaffCandidate,
  guide: StaffCandidate | null,
): TripNotification[] {
  const base = {
    tripId,
    bookingRef: b.ref,
    program: b.programName,
    plannedStart: b.window.start.toISOString(),
    plannedEnd: b.window.end.toISOString(),
    pickup: { districtId: b.pickupDistrictId, details: b.pickupDetails },
    pax: b.pax,
    vehicle: { name: vehicle.name, plateNumber: vehicle.plateNumber },
    itinerary: b.itinerary,
  };

  const out: TripNotification[] = [
    {
      recipientUserId: driver.userId,
      recipientRole: "DRIVER",
      channel: "PUSH",
      title: `New trip ${b.ref}: ${b.programName}`,
      payload: { ...base, counterpart: guide ? { name: guide.fullName, phone: guide.phone } : null },
    },
  ];
  if (guide) {
    out.push({
      recipientUserId: guide.userId,
      recipientRole: "GUIDE",
      channel: "PUSH",
      title: `New tour ${b.ref}: ${b.programName}`,
      payload: { ...base, counterpart: { name: driver.fullName, phone: driver.phone } },
    });
  }
  return out;
}
