import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser, tenantWhere } from "@/lib/auth";
import { autoDispatch, cancelBooking } from "@/lib/actions";
import { formatDateTime, formatMoney } from "@/lib/format";
import { StatusBadge } from "@/components/StatusBadge";

export const dynamic = "force-dynamic";

export default async function BookingDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ dispatchError?: string }>;
}) {
  const user = await requireUser();
  const { id } = await params;
  const { dispatchError } = await searchParams;

  const booking = await prisma.booking.findFirst({
    where: { id, ...tenantWhere(user) },
    include: {
      company: true,
      program: { include: { stops: { orderBy: { seq: "asc" } } } },
      vehicleType: true,
      contract: true,
      pickupDistrict: { include: { city: true } },
      trips: {
        include: { vehicle: true, driver: true, guide: true },
        orderBy: { createdAt: "desc" },
      },
    },
  });
  if (!booking) notFound();

  const canManage = ["ADMIN", "OPERATION"].includes(user.role) || user.role === "SUPER_ADMIN";
  const activeTrip = booking.trips.find((t) => t.status !== "CANCELLED");
  const vatAmount = (booking.priceNet * booking.vatRate) / 100;

  return (
    <>
      <div className="page-header">
        <div>
          <h1>
            {booking.ref} — {booking.program.name}
          </h1>
          <p className="subtitle">
            {booking.company.name} · {formatDateTime(booking.startsAt)}
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <StatusBadge value={booking.status} />
          {canManage && booking.status === "CONFIRMED" && (
            <form action={autoDispatch}>
              <input type="hidden" name="bookingId" value={booking.id} />
              <button>⚡ Auto-dispatch</button>
            </form>
          )}
          {canManage && !["COMPLETED", "CANCELLED"].includes(booking.status) && (
            <form action={cancelBooking}>
              <input type="hidden" name="id" value={booking.id} />
              <button className="secondary">Cancel booking</button>
            </form>
          )}
        </div>
      </div>

      {dispatchError && (
        <div className="card" style={{ borderColor: "var(--red)", background: "var(--red-soft)" }}>
          <strong>Dispatch failed:</strong> {dispatchError}
          <div className="subtitle">
            Fix availability (shifts, vehicle type, languages, overlaps) and try again, or assign
            manually from the dispatch board.
          </div>
        </div>
      )}

      <div className="two-col">
        <div className="card">
          <h2>Booking</h2>
          <dl className="meta-list">
            <div>
              <dt>Window</dt>
              <dd>
                {formatDateTime(booking.startsAt)} → {formatDateTime(booking.endsAt)}
              </dd>
            </div>
            <div>
              <dt>Passengers</dt>
              <dd>{booking.pax}</dd>
            </div>
            <div>
              <dt>Vehicle type</dt>
              <dd>{booking.vehicleType.name}</dd>
            </div>
            <div>
              <dt>Pickup</dt>
              <dd>
                {booking.pickupDistrict
                  ? `${booking.pickupDistrict.city.name} — ${booking.pickupDistrict.name}`
                  : "—"}
                {booking.pickupDetails ? ` · ${booking.pickupDetails}` : ""}
              </dd>
            </div>
            <div>
              <dt>Guest</dt>
              <dd>{booking.guestName ?? "—"}</dd>
            </div>
            <div>
              <dt>Languages (required)</dt>
              <dd>{booking.requiredLanguages || "any"}</dd>
            </div>
            <div>
              <dt>Contract</dt>
              <dd>{booking.contract?.partyName ?? "Walk-in"}</dd>
            </div>
            <div>
              <dt>Net price</dt>
              <dd>{formatMoney(booking.priceNet)}</dd>
            </div>
            <div>
              <dt>VAT ({booking.vatRate}%)</dt>
              <dd>{formatMoney(vatAmount)}</dd>
            </div>
            <div>
              <dt>Gross</dt>
              <dd>{formatMoney(booking.priceNet + vatAmount)}</dd>
            </div>
          </dl>
        </div>

        <div className="card">
          <h2>Assignment</h2>
          {!activeTrip ? (
            <p className="empty">No trip assigned yet.</p>
          ) : (
            <dl className="meta-list">
              <div>
                <dt>Status</dt>
                <dd>
                  <StatusBadge value={activeTrip.status} />
                </dd>
              </div>
              <div>
                <dt>Vehicle</dt>
                <dd>
                  {activeTrip.vehicle ? `${activeTrip.vehicle.name} (${activeTrip.vehicle.plateNumber})` : "—"}
                </dd>
              </div>
              <div>
                <dt>Driver (Şofýor)</dt>
                <dd>{activeTrip.driver?.fullName ?? "—"}</dd>
              </div>
              <div>
                <dt>Guide</dt>
                <dd>{activeTrip.guide?.fullName ?? "—"}</dd>
              </div>
              <div>
                <dt>Dispatch</dt>
                <dd>
                  {activeTrip.dispatchMode}
                  {activeTrip.dispatchScore != null ? ` · score ${activeTrip.dispatchScore}` : ""}
                </dd>
              </div>
              <div>
                <dt>Actual start / end</dt>
                <dd>
                  {activeTrip.actualStart ? formatDateTime(activeTrip.actualStart) : "—"} /{" "}
                  {activeTrip.actualEnd ? formatDateTime(activeTrip.actualEnd) : "—"}
                </dd>
              </div>
            </dl>
          )}
        </div>
      </div>

      {booking.program.stops.length > 0 && (
        <div className="card">
          <h2>Itinerary — {booking.program.name}</h2>
          <ul className="timeline">
            {booking.program.stops.map((s) => (
              <li key={s.id}>
                <div className="when">+{s.offsetMinutes} min</div>
                {s.title}
              </li>
            ))}
          </ul>
        </div>
      )}

      <p>
        <Link href="/bookings">← All bookings</Link>
      </p>
    </>
  );
}
