export const BOOKING_STATUSES = [
  "INQUIRY",
  "QUOTED",
  "CONFIRMED",
  "PAID",
  "COMPLETED",
  "CANCELLED",
] as const;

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
