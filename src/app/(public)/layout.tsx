import Link from "next/link";

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="site">
      <header className="site-header">
        <div className="site-container site-header-inner">
          <Link href="/" className="site-brand">
            <span className="brand-mark">V</span>
            <span>
              Voyage <em>Tours &amp; Transfers</em>
            </span>
          </Link>
          <nav className="site-nav">
            <a href="#tours">Tours</a>
            <a href="#why">Why us</a>
            <a href="#contact">Contact</a>
            <a href="#book" className="site-cta">
              Book now
            </a>
          </nav>
        </div>
      </header>
      {children}
      <footer className="site-footer">
        <div className="site-container site-footer-inner">
          <div>
            <div className="site-brand" style={{ marginBottom: 8 }}>
              <span className="brand-mark">V</span>
              <span>
                Voyage <em>Tours &amp; Transfers</em>
              </span>
            </div>
            <p>Tours, airport transfers, and charters — on time, every time.</p>
          </div>
          <div id="contact">
            <h3>Contact</h3>
            <p>
              📞 +1 555 0100
              <br />
              ✉️ bookings@voyage.example.com
              <br />
              📍 12 Harbour Road, Old Town
            </p>
          </div>
          <div>
            <h3>Hours</h3>
            <p>
              Mon–Sat: 07:00 – 21:00
              <br />
              Sun: 08:00 – 18:00
            </p>
            <p style={{ marginTop: 10 }}>
              <Link href="/dashboard">Staff area →</Link>
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
