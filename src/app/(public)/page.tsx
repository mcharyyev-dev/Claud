import { prisma } from "@/lib/db";
import { submitBookingRequest } from "@/lib/actions";
import { formatMoney } from "@/lib/format";
import { labelize } from "@/lib/constants";

export const dynamic = "force-dynamic";

const TYPE_ICONS: Record<string, string> = {
  TOUR: "🧭",
  TRANSFER: "🛬",
  CHARTER: "🚌",
  ROUTE: "🗺",
};

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string }>;
}) {
  const { sent } = await searchParams;
  const [tours, vehicleCount, driverCount, completedTrips] = await Promise.all([
    prisma.tour.findMany({ where: { active: true }, orderBy: { basePrice: "asc" } }),
    prisma.vehicle.count(),
    prisma.driver.count(),
    prisma.trip.count({ where: { status: "COMPLETED" } }),
  ]);

  const minDate = new Date().toISOString().slice(0, 10);

  return (
    <main>
      <section className="site-hero">
        <div className="site-container">
          <h1>
            See more. <span>Worry less.</span>
          </h1>
          <p>
            Guided tours, private airport transfers, and group charters — with a modern
            fleet, professional drivers, and a dispatch team that never sleeps.
          </p>
          <div className="site-hero-actions">
            <a href="#book" className="site-cta">
              Request a booking
            </a>
            <a href="#tours" className="site-cta ghost">
              Browse tours
            </a>
          </div>
        </div>
      </section>

      <section className="site-section" id="tours">
        <div className="site-container">
          <h2>Tours &amp; transfers</h2>
          <p className="site-section-sub">
            Handpicked experiences and reliable rides, priced per person.
          </p>
          {tours.length === 0 ? (
            <p>Our catalog is being updated — contact us for current offers.</p>
          ) : (
            <div className="site-tour-grid">
              {tours.map((tour) => (
                <div key={tour.id} className="site-tour-card">
                  <div className="site-tour-icon">{TYPE_ICONS[tour.type] ?? "🧭"}</div>
                  <div className="site-tour-type">{labelize(tour.type)}</div>
                  <h3>{tour.name}</h3>
                  {tour.description ? <p>{tour.description}</p> : null}
                  <div className="site-tour-meta">
                    <span>
                      {tour.durationDays > 1 ? `${tour.durationDays} days` : "1 day"}
                    </span>
                    <strong>from {formatMoney(tour.basePrice)}</strong>
                  </div>
                  <a href="#book" className="site-cta small">
                    Book this
                  </a>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="site-section alt" id="why">
        <div className="site-container">
          <h2>Why travel with Voyage</h2>
          <div className="site-why-grid">
            <div>
              <div className="site-why-num">{vehicleCount}+</div>
              <h3>Modern fleet</h3>
              <p>Air-conditioned buses, minibuses, and private cars — inspected daily.</p>
            </div>
            <div>
              <div className="site-why-num">{driverCount}+</div>
              <h3>Professional drivers</h3>
              <p>Licensed, experienced, and multilingual drivers who know every road.</p>
            </div>
            <div>
              <div className="site-why-num">{completedTrips}+</div>
              <h3>Trips completed</h3>
              <p>Live dispatch tracking on every trip means we&apos;re never late.</p>
            </div>
            <div>
              <div className="site-why-num">24/7</div>
              <h3>Always reachable</h3>
              <p>Flight delayed? Plans changed? Our dispatch desk answers around the clock.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="site-section" id="book">
        <div className="site-container site-book">
          <div>
            <h2>Request a booking</h2>
            <p className="site-section-sub">
              Tell us what you need — we&apos;ll confirm availability and price within a few
              hours. No payment required to inquire.
            </p>
            {sent ? (
              <div className="site-success">
                ✅ Thank you! Your request has been received — our team will get back to
                you shortly.
              </div>
            ) : null}
          </div>
          <form action={submitBookingRequest} className="site-form">
            <label className="field">
              Your name
              <input type="text" name="name" required placeholder="Jane Smith" />
            </label>
            <label className="field">
              Email
              <input type="email" name="email" required placeholder="you@example.com" />
            </label>
            <label className="field">
              Phone (optional)
              <input type="tel" name="phone" placeholder="+1 555 0100" />
            </label>
            <label className="field">
              Tour or transfer
              <select name="tourId" required defaultValue="">
                <option value="" disabled>
                  Choose…
                </option>
                {tours.map((tour) => (
                  <option key={tour.id} value={tour.id}>
                    {tour.name} — from {formatMoney(tour.basePrice)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Date
              <input type="date" name="date" required min={minDate} />
            </label>
            <label className="field">
              Passengers
              <input type="number" name="pax" min={1} defaultValue={2} />
            </label>
            <label className="field field-full">
              Anything else?
              <textarea
                name="message"
                rows={3}
                placeholder="Hotel name, flight number, special requests…"
              />
            </label>
            <div className="field-full">
              <button type="submit" className="site-cta">
                Send request
              </button>
            </div>
          </form>
        </div>
      </section>
    </main>
  );
}
