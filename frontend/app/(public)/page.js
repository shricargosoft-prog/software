import Link from 'next/link';
import TrackForm from '@/components/TrackForm';
import SiteLoader from '@/components/site/SiteLoader';
import RevealText from '@/components/site/RevealText';
import { COMPANY } from '@/lib/company';

// Marks repeat visits (same browser session) before first paint so the loader is skipped without a flash
const LOADER_SKIP = "try{if(sessionStorage.getItem('sx-loaded'))document.documentElement.setAttribute('data-sx-loaded','')}catch(e){}";

const SERVICES = [
  { title: 'Surface Cargo', text: 'Heavy and bulk consignments by road, booked by weight with clear state-wise rates.' },
  { title: 'Express Parcel', text: 'Small parcels and documents moved on priority from our Ahmedabad hub.' },
  { title: 'Part Load (PTL)', text: 'Share the truck, pay for your load. Chargeable weight is calculated fairly — actual or volumetric.' },
  { title: 'Door Pickup & Delivery', text: 'We collect from your shop or godown and deliver to the receiver’s door.' },
  { title: 'Business Accounts', text: 'Book on credit, get one GST invoice a month and your own login to see shipments and bills.' },
  { title: 'Cash & To Pay', text: 'Walk in and pay at booking, or let the receiver pay on delivery.' },
];

const STEPS = [
  { n: '01', title: 'Book', text: 'Walk in or book on your business account. Docket printed with a barcode.', icon: 'M4 7h16v12H4zM4 7l2-3h12l2 3M9 11h6' },
  { n: '02', title: 'Dispatch', text: 'Your parcel is scanned out on a manifest to the destination branch.', icon: 'M3 7h11v9H3zM14 10h4l3 3v3h-7M7.5 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM17.5 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z' },
  { n: '03', title: 'Track', text: 'Every scan shows up online. Type the docket number — no login needed.', icon: 'M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21ZM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z' },
  { n: '04', title: 'Deliver', text: 'Delivered to the door with proof of delivery saved against the docket.', icon: 'M5 12.5 10 17 19 7' },
];

const TAGS = ['Surface cargo', 'Express parcel', 'Part load', 'Door pickup', 'Business accounts', 'Cash booking', 'To Pay', 'GST invoices', 'Live tracking', 'Proof of delivery'];

const BRANCHES = [
  { city: 'Ahmedabad', tag: 'Main hub', address: COMPANY.address, phone: COMPANY.phone },
  { city: 'Branch name', tag: 'Branch', address: 'Lorem ipsum dolor sit amet, City, State', phone: COMPANY.phone },
  { city: 'Branch name', tag: 'Branch', address: 'Lorem ipsum dolor sit amet, City, State', phone: COMPANY.phone },
];

const Arrow = ({ size = 22 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M7 17 17 7M8 7h9v9" />
  </svg>
);

export default function HomePage() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: LOADER_SKIP }} />
      <SiteLoader />

      {/* Hero: big type + docket box */}
      <section className="sx-hero" id="track">
        <div className="sx-wrap sx-hero-inner">
          <p className="sx-hero-kicker">
            <span className="sx-dot" aria-hidden="true" />
            Courier &amp; cargo · {COMPANY.hubCity}, {COMPANY.hubState}
          </p>
          <div className="sx-badge" aria-hidden="true">
            <svg className="ring" viewBox="0 0 120 120">
              <defs><path id="sx-ring" d="M60 60m-46 0a46 46 0 1 1 92 0a46 46 0 1 1-92 0" /></defs>
              <text><textPath href="#sx-ring" textLength="286" lengthAdjust="spacing">Book · Dispatch · Track · Deliver ·</textPath></text>
            </svg>
            <span className="sx-badge-core">
              <svg width="36" height="36" viewBox="0 0 34 34"><path d="M9 13.5 17 9l8 4.5v8L17 26l-8-4.5z" fill="currentColor" /><path d="M9 13.5 17 18l8-4.5M17 18v8" stroke="#121213" strokeWidth="1.6" fill="none" /></svg>
            </span>
          </div>
          <h1 className="sx-hero-title">
            <span><span>Shree</span> <span>Express</span></span>
            <span><span className="sx-outline">Cargo</span></span>
          </h1>

          <div className="sx-hero-track">
            <div>
              <h2>Track your shipment</h2>
              <p>Enter the docket number from your receipt. No login needed.</p>
            </div>
            <TrackForm variant="hero" />
          </div>
        </div>

        <ul className="sx-wrap sx-hero-foot" aria-label="Highlights">
          <li>(01) {COMPANY.hubCity} hub</li>
          <li>(02) All-India delivery</li>
          <li>(03) Live tracking</li>
        </ul>
      </section>

      {/* Moving strip of services */}
      <div className="sx-marquee" aria-hidden="true">
        <div className="sx-marquee-track">
          {[0, 1].map((k) => (
            <div key={k} className="sx-marquee-row">
              {TAGS.map((t) => <span key={t} className="sx-tag">{t}</span>)}
            </div>
          ))}
        </div>
      </div>

      {/* Statement */}
      <section className="sx-section sx-light" id="about">
        <div className="sx-wrap sx-statement">
          <p className="sx-label">(About us)</p>
          <RevealText
            className="sx-statement-text"
            text={`We move parcels for shops, traders and businesses from our *Ahmedabad hub to cities across *India — booked in minutes, *tracked at every step and delivered with proof.`}
          />
          <div className="sx-statement-foot">
            <p>{COMPANY.name} handles everything from a single document to a full part load. Walk-in customers pay at the counter; businesses get a monthly GST bill and their own login.</p>
            <Link href="/#services" className="sx-link">What we carry <Arrow size={18} /></Link>
          </div>
        </div>
      </section>

      {/* Services */}
      <section className="sx-section sx-dark" id="services">
        <div className="sx-wrap">
          <div className="sx-head">
            <p className="sx-label">(01) Services</p>
            <h2 className="sx-title">What we<br />carry</h2>
          </div>
          <ol className="sx-rows">
            {SERVICES.map((s, i) => (
              <li key={s.title} className="sx-row">
                <span className="sx-row-n">{String(i + 1).padStart(2, '0')}</span>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* How it works */}
      <section className="sx-section sx-light" id="process">
        <div className="sx-wrap">
          <div className="sx-head sx-head-dark">
            <p className="sx-label">(02) How it works</p>
            <h2 className="sx-title">Four steps,<br />one docket</h2>
          </div>
          <div className="sx-cards">
            {STEPS.map((s) => (
              <article key={s.n} className="sx-card">
                <div className="sx-card-top">
                  <span className="sx-card-n">{s.n}</span>
                  <svg width="30" height="30" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={s.icon} /></svg>
                </div>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Business accounts */}
      <section className="sx-section sx-light sx-tight">
        <div className="sx-wrap">
          <div className="sx-frame">
            <p className="sx-label">(03) For businesses</p>
            <h2 className="sx-frame-title">Ship more.<br /><em>Pay monthly.</em></h2>
            <div className="sx-frame-foot">
              <ul>
                <li>Your own rates and credit limit</li>
                <li>One GST invoice every month</li>
                <li>Login to see shipments, bills and outstanding</li>
              </ul>
              <div className="sx-frame-actions">
                <Link href="/#contact" className="sx-btn sx-btn-orange">Open an account</Link>
                <Link href="/login/client" className="sx-btn sx-btn-line">Client login <Arrow size={18} /></Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Branches */}
      <section className="sx-section sx-dark" id="branches">
        <div className="sx-wrap">
          <div className="sx-head">
            <p className="sx-label">(04) Branches</p>
            <h2 className="sx-title">Where to<br />find us</h2>
          </div>
          <ul className="sx-branches">
            {BRANCHES.map((b, i) => (
              <li key={i} className={b.tag === 'Main hub' ? 'is-hub' : undefined}>
                <h3>{b.city}</h3>
                <span className="sx-branch-tag">{b.tag}</span>
                <p>{b.address}</p>
                <a href={`tel:${b.phone.replace(/\s/g, '')}`}>{b.phone}</a>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Contact */}
      <section className="sx-contact" id="contact">
        <div className="sx-wrap">
          <p className="sx-label">(05) Contact</p>
          <h2 className="sx-contact-title">Let&apos;s move<br />your cargo</h2>
          <div className="sx-contact-grid">
            <a href={`tel:${COMPANY.phone.replace(/\s/g, '')}`} className="sx-contact-item">
              <span>Call</span><b>{COMPANY.phone}</b><Arrow />
            </a>
            <a href={`mailto:${COMPANY.email}`} className="sx-contact-item">
              <span>Email</span><b>{COMPANY.email}</b><Arrow />
            </a>
            <div className="sx-contact-item">
              <span>Visit</span><b>{COMPANY.address}</b>
            </div>
            <div className="sx-contact-item">
              <span>Hours</span><b>{COMPANY.hours}</b>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
