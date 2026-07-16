import { labelize } from "@/lib/constants";

const COLORS: Record<string, string> = {
  // Booking pipeline
  INQUIRY: "badge-slate",
  CONFIRMED: "badge-blue",
  DISPATCHED: "badge-violet",
  IN_PROGRESS: "badge-amber",
  COMPLETED: "badge-green",
  CANCELLED: "badge-red",
  NO_SHOW: "badge-red",
  // Trips
  ASSIGNED: "badge-blue",
  ACCEPTED: "badge-violet",
  STARTED: "badge-amber",
  // Fleet & staff
  ACTIVE: "badge-green",
  MAINTENANCE: "badge-amber",
  RETIRED: "badge-slate",
  ON_LEAVE: "badge-amber",
  INACTIVE: "badge-slate",
  // Contracts & invoices
  DRAFT: "badge-slate",
  EXPIRED: "badge-slate",
  TERMINATED: "badge-red",
  ISSUED: "badge-blue",
  PARTIALLY_PAID: "badge-amber",
  PAID: "badge-green",
  VOID: "badge-slate",
  SUPPLIER: "badge-amber",
  CUSTOMER: "badge-blue",
  RECEIVABLE: "badge-blue",
  PAYABLE: "badge-amber",
  // Program types
  TOUR: "badge-blue",
  TRANSFER: "badge-green",
  CHARTER: "badge-violet",
  SCHEDULED_ROUTE: "badge-amber",
  // Roles
  SUPER_ADMIN: "badge-red",
  ADMIN: "badge-violet",
  OPERATION: "badge-blue",
  ACCOUNTANT: "badge-amber",
  DRIVER: "badge-green",
  GUIDE: "badge-slate",
  // Company status
  PENDING_APPROVAL: "badge-amber",
  SUSPENDED: "badge-red",
};

export function StatusBadge({ value }: { value: string }) {
  return <span className={`badge ${COLORS[value] ?? "badge-slate"}`}>{labelize(value)}</span>;
}
