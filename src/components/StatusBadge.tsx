import { labelize } from "@/lib/constants";

const COLORS: Record<string, string> = {
  UNASSIGNED: "badge-amber",
  ASSIGNED: "badge-blue",
  DISPATCHED: "badge-violet",
  EN_ROUTE: "badge-cyan",
  INQUIRY: "badge-slate",
  QUOTED: "badge-amber",
  CONFIRMED: "badge-blue",
  PAID: "badge-violet",
  COMPLETED: "badge-green",
  CANCELLED: "badge-red",
  AVAILABLE: "badge-green",
  ON_TRIP: "badge-blue",
  MAINTENANCE: "badge-amber",
  OFF_DUTY: "badge-slate",
  INDIVIDUAL: "badge-slate",
  CORPORATE: "badge-blue",
  AGENCY: "badge-violet",
  TOUR: "badge-blue",
  TRANSFER: "badge-green",
  CHARTER: "badge-violet",
  ROUTE: "badge-amber",
};

export function StatusBadge({ value }: { value: string }) {
  return <span className={`badge ${COLORS[value] ?? "badge-slate"}`}>{labelize(value)}</span>;
}
