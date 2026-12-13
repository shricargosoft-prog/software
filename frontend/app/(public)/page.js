import TrackForm from '@/components/TrackForm';
import { COMPANY } from '@/lib/company';

const LOREM = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.';

const SERVICES = [
  { icon: '🚚', title: 'Surface Cargo', text: LOREM },
  { icon: '⚡', title: 'Express Parcel', text: LOREM },
  { icon: '📦', title: 'Part Load (PTL)', text: LOREM },
  { icon: '🏠', title: 'Door Pickup & Delivery', text: LOREM },
  { icon: '🏢', title: 'Business Accounts', text: LOREM },
  { icon: '💳', title: 'Cash & To Pay Booking', text: LOREM },
];

const BRANCHES = [
  { name: 'Ahmedabad', tag: 'Main Hub', address: COMPANY.address, phone: COMPANY.phone },
  { name: 'Branch name', tag: 'Branch', address: 'Lorem ipsum dolor sit amet, City, State', phone: COMPANY.phone },
  { name: 'Branch name', tag: 'Branch', address: 'Lorem ipsum dolor sit amet, City, State', phone: COMPANY.phone },
];

export default function HomePage() {
  return (
    <>
      {/* Hero + tracking */}
      <section className="hero" id="track">
        <div className="site-wrap hero-grid">
          <div className="hero-copy">
            <span className="eyebrow">Ahmedabad · All India</span>
            <h1>{COMPANY.tagline}</h1>
            <p>Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.</p>
            <ul className="hero-points">
              <li>✓ Door-to-door delivery</li>
              <li>✓ Live shipment tracking</li>
              <li>✓ GST invoices for businesses</li>
            </ul>
          </div>
          <div className="hero-track">
            <h2>Track your shipment</h2>
            <p>Enter the docket number printed on your receipt.</p>
            <TrackForm />
          </div>
        </div>
      </section>

      {/* Services */}
      <section className="section" id="services">
        <div className="site-wrap">
          <h2 className="section-title">Our services</h2>
          <p className="section-sub">{LOREM}</p>
          <div className="cards">
            {SERVICES.map((s) => (
              <article key={s.title} className="info-card">
                <span className="info-icon" aria-hidden="true">{s.icon}</span>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* About */}
      <section className="section section-alt" id="about">
        <div className="site-wrap about-grid">
          <div>
            <h2 className="section-title">About {COMPANY.name}</h2>
            <p>{LOREM} Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.</p>
            <p>Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident.</p>
          </div>
          <ul className="about-points">
            <li><b>Reliable</b><span>Lorem ipsum dolor sit amet, consectetur adipiscing elit.</span></li>
            <li><b>Transparent</b><span>Lorem ipsum dolor sit amet, consectetur adipiscing elit.</span></li>
            <li><b>Business friendly</b><span>Lorem ipsum dolor sit amet, consectetur adipiscing elit.</span></li>
          </ul>
        </div>
      </section>

      {/* Branches */}
      <section className="section" id="branches">
        <div className="site-wrap">
          <h2 className="section-title">Our branches</h2>
          <p className="section-sub">{LOREM}</p>
          <div className="cards">
            {BRANCHES.map((b, i) => (
              <article key={i} className="info-card branch-card">
                <span className={`branch-tag ${b.tag === 'Main Hub' ? 'hub' : ''}`}>{b.tag}</span>
                <h3>{b.name}</h3>
                <p>{b.address}</p>
                <p className="muted">{b.phone}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Contact */}
      <section className="section section-alt" id="contact">
        <div className="site-wrap contact-grid">
          <div>
            <h2 className="section-title">Contact us</h2>
            <p>{LOREM}</p>
          </div>
          <dl className="contact-list">
            <dt>Address</dt><dd>{COMPANY.address}</dd>
            <dt>Phone</dt><dd><a href={`tel:${COMPANY.phone.replace(/\s/g, '')}`}>{COMPANY.phone}</a></dd>
            <dt>Email</dt><dd><a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a></dd>
            <dt>Hours</dt><dd>{COMPANY.hours}</dd>
          </dl>
        </div>
      </section>
    </>
  );
}
