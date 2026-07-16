export const BOOKING_STATUSES = [
  "INQUIRY",
  "CONFIRMED",
  "DISPATCHED",
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELLED",
] as const;

export const TRIP_STATUSES = ["ASSIGNED", "ACCEPTED", "STARTED", "COMPLETED", "CANCELLED"] as const;

export const PROGRAM_TYPES = ["TOUR", "TRANSFER", "CHARTER", "SCHEDULED_ROUTE"] as const;

export const PAYMENT_METHODS = ["CASH", "CARD", "BANK_TRANSFER", "CHEQUE", "ONLINE"] as const;

export const STAFF_ROLES = ["ADMIN", "OPERATION", "ACCOUNTANT", "DRIVER", "GUIDE"] as const;

export function labelize(value: string): string {
  return value
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}
