export const BOOKING_STATUSES = [
  "INQUIRY",
  "QUOTED",
  "CONFIRMED",
  "PAID",
  "COMPLETED",
  "CANCELLED",
] as const;

export const TRIP_STATUSES = [
  "UNASSIGNED",
  "ASSIGNED",
  "DISPATCHED",
  "EN_ROUTE",
  "COMPLETED",
  "CANCELLED",
] as const;

// Trips in these statuses occupy their vehicle/driver for the time window.
export const ACTIVE_TRIP_STATUSES = ["ASSIGNED", "DISPATCHED", "EN_ROUTE"] as const;

export const CUSTOMER_TYPES = ["INDIVIDUAL", "CORPORATE", "AGENCY"] as const;

export const TOUR_TYPES = ["TOUR", "TRANSFER", "CHARTER", "ROUTE"] as const;

export const VEHICLE_TYPES = ["BUS", "MINIBUS", "VAN", "CAR", "BOAT"] as const;

export const PAYMENT_METHODS = ["CASH", "CARD", "BANK_TRANSFER", "ONLINE"] as const;

export const COMM_CHANNELS = ["PHONE", "EMAIL", "WHATSAPP", "IN_PERSON"] as const;

export function labelize(value: string): string {
  return value
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}
