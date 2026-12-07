import { useEffect, useRef, useState, lazy, Suspense } from 'react';
import { Link } from 'react-router-dom';
import {
  ShieldCheck, Leaf, ClipboardList, Phone, Mail, MapPin,
  Clock, BadgeCheck, ArrowRight, Home, Store, Landmark, Receipt,
} from '@/components/homepage-icons';

// Logos served from /public so they match the <link rel="preload"> hints exactly
// and are discoverable during HTML parse (zero JS dependency for LCP).
const sgvLogo = '/sgv-logo.webp';
const lawmaLogo = '/lawma-logo.webp';
const lagosCoatOfArms = '/lagos-coat.webp';

const ImageCarousel = lazy(() => import('@/components/ImageCarousel'));
const ContactForm = lazy(() => import('@/components/ContactForm'));


const PROPERTY_CLASSES = [
  { type: 'Residential', description: 'Houses, apartments, flats and residential properties', icon: Home },
  { type: 'Commercial', description: 'Shops, offices, warehouses and business premises', icon: Store },
  { type: 'Organizational / Institutions', description: 'Schools, hospitals, government and religious bodies', icon: Landmark },
] as const;

const FEATURES = [
  { icon: ShieldCheck, title: 'Secure Online Payments', description: 'Pay your waste disposal bills securely using your customer reference code', color: 'bg-primary' },
  { icon: ClipboardList, title: 'Invoice Tracking', description: 'Track your current charges, net arrears, and total amount due monthly', color: 'bg-secondary' },
  { icon: BadgeCheck, title: 'Instant Confirmation', description: 'Receive immediate payment confirmation and digital receipts', color: 'bg-accent' },
] as const;

const Index = () => {
  const mapRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const [mapVisible, setMapVisible] = useState(false);
  const [formVisible, setFormVisible] = useState(false);

  // Combine all initial DOM ops into one rAF — avoids forced reflow from sync writes during mount
  useEffect(() => {
    const root = document.documentElement;
    const wasDark = root.classList.contains('dark');
    requestAnimationFrame(() => {
      const skel = document.getElementById('hp-skel');
      if (skel) skel.remove();
      if (wasDark) root.classList.remove('dark');
    });
    return () => {
      const stored = localStorage.getItem('theme');
      if (stored === 'dark' || (wasDark && stored !== 'light')) {
        root.classList.add('dark');
      }
    };
  }, []);

  useEffect(() => {
    const targets: Array<[HTMLDivElement | null, (v: boolean) => void]> = [
      [mapRef.current, setMapVisible],
      [formRef.current, setFormVisible],
    ];
    const observers = targets.map(([el, set]) => {
      if (!el) return null;
      const observer = new IntersectionObserver(
        ([entry]) => {
          if (entry.isIntersecting) {
            set(true);
            observer.disconnect();
          }
        },
        { rootMargin: '300px' }
      );
      observer.observe(el);
      return observer;
    });
    return () => observers.forEach(o => o?.disconnect());
  }, []);


  return (
    <>
      {/* Index.html already provides full SEO meta for "/" — skip the
          client-side Seo effect to eliminate ~16 unnecessary DOM writes
          on the LCP frame for first-time visitors. */}
      <div className="min-h-screen bg-background overflow-hidden">

      <header className="relative bg-card border-b border-border shadow-sm" role="banner">
        <div className="max-w-7xl mx-auto px-4 py-4">
          <nav className="flex items-center justify-center gap-10 sm:gap-14 md:gap-20 lg:gap-28" aria-label="Partner logos">
            <picture>
              <source srcSet="/sgv-logo.avif" type="image/avif" />
              <img src={sgvLogo} alt="Strathmore Global Ventures Logo" loading="eager" decoding="sync" fetchPriority="high" width="96" height="96" className="h-16 w-16 sm:h-20 sm:w-20 md:h-24 md:w-24 object-cover rounded-full" />
            </picture>
            <picture>
              <source srcSet="/lawma-logo.avif" type="image/avif" />
              <img src={lawmaLogo} alt="LAWMA Logo" loading="eager" decoding="sync" fetchPriority="high" width="112" height="112" className="h-20 w-20 sm:h-24 sm:w-24 md:h-28 md:w-28 object-contain" />
            </picture>
            <picture>
              <source srcSet="/lagos-coat.avif" type="image/avif" />
              <img src={lagosCoatOfArms} alt="Lagos State Coat of Arms" loading="eager" decoding="sync" fetchPriority="high" width="144" height="144" className="h-24 w-24 sm:h-28 sm:w-28 md:h-36 md:w-36 object-contain" />
            </picture>

          </nav>
        </div>
      </header>

      <main className="relative" role="main">
        <div className="max-w-7xl mx-auto px-4 py-12 md:py-20">
          <section className="text-center mb-12" aria-label="Welcome">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-primary/10 border border-primary/30 text-foreground mb-6">
              <Leaf className="h-4 w-4 text-primary" aria-hidden="true" />
              <span className="text-sm font-semibold">Placing Our Customers and the Environment First</span>
            </div>

            <h1 className="text-3xl md:text-5xl lg:text-6xl font-bold font-display mb-4 text-foreground">
              <span className="text-primary">Lagos Waste Management Authority</span>
            </h1>

            <p className="text-lg md:text-xl text-muted-foreground max-w-3xl mx-auto mb-4">In Conjunction With</p>

            <h2 className="text-2xl md:text-3xl lg:text-4xl font-bold font-display mb-8 text-secondary">Strathmore Global Ventures</h2>

            <p className="text-lg text-muted-foreground max-w-2xl mx-auto mb-10">
              Online Waste Disposal Bill Payment Portal. Pay your waste management bills securely and conveniently.
            </p>

            <div className="flex flex-col sm:flex-row gap-4 justify-center mb-12">
              <Link to="/customer-auth" aria-label="Go to bill payment login page">
                <button
                  type="button"
                  className="w-full sm:w-auto h-16 px-10 text-lg bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl font-bold inline-flex items-center justify-center gap-3 group select-none active:scale-[0.97] transition-transform duration-75"
                  style={{
                    touchAction: 'manipulation',
                    WebkitTapHighlightColor: 'transparent',
                    cursor: 'pointer',
                    userSelect: 'none',
                    WebkitUserSelect: 'none',
                    minHeight: '64px',
                    minWidth: '200px',
                  }}
                >
                  <Receipt className="h-6 w-6" aria-hidden="true" />
                  Pay Bill
                  <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-1" aria-hidden="true" />
                </button>
              </Link>
            </div>
          </section>

          <section className="mb-12" aria-label="Waste management operations gallery">
            <Suspense
              fallback={
                <div className="relative w-full h-[280px] sm:h-[340px] md:h-[400px] rounded-2xl overflow-hidden shadow-lg bg-muted/30">
                  <picture>
                    <source srcSet="/waste-1-sm.avif" media="(max-width:640px)" type="image/avif" />
                    <source srcSet="/waste-1.avif" type="image/avif" />
                    <source srcSet="/waste-1-sm.webp" media="(max-width:640px)" type="image/webp" />
                    <img
                      src="/waste-1.webp"
                      alt="Waste management service 1"
                      className="absolute inset-0 w-full h-full object-cover"
                      loading="eager"
                      decoding="sync"
                      fetchPriority="high"
                      width="800"
                      height="400"
                    />
                  </picture>
                </div>

              }
            >
              <ImageCarousel />
            </Suspense>
          </section>

          <section className="mb-12 content-auto" aria-label="Property classes served">
            <h3 className="text-xl md:text-2xl font-bold font-display text-center mb-6 text-foreground">Property Classes & Billing</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 md:gap-6">
              {PROPERTY_CLASSES.map((property) => (
                <div key={property.type} className="bg-card border border-border/50 hover:border-primary/30 transition-colors duration-200 h-full rounded-lg">
                  <div className="p-5 md:p-6 text-center">
                    <property.icon className="h-8 w-8 md:h-10 md:w-10 mx-auto mb-3 text-primary" aria-hidden="true" />
                    <h4 className="font-bold text-foreground mb-1 text-sm md:text-base">{property.type}</h4>
                    <p className="text-xs md:text-sm text-muted-foreground">{property.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="grid md:grid-cols-3 gap-6 mb-12 content-auto" aria-label="Portal features">
            {FEATURES.map((feature) => (
              <article key={feature.title} className="h-full">
                <div className="bg-card border border-border/50 hover:border-primary/30 transition-colors duration-200 h-full rounded-lg">
                  <div className="pt-6 pb-6 text-center">
                    <div className={`w-14 h-14 mx-auto ${feature.color} rounded-xl flex items-center justify-center mb-4 shadow-lg`}>
                      <feature.icon className="h-7 w-7 text-white" aria-hidden="true" />
                    </div>
                    <h3 className="text-lg font-bold mb-2 font-display text-foreground">{feature.title}</h3>
                    <p className="text-muted-foreground text-sm">{feature.description}</p>
                  </div>
                </div>
              </article>
            ))}
          </section>

          <section className="mb-12 content-auto" aria-label="Legal notice">
            <div className="bg-primary/5 border border-primary/20 rounded-lg">
              <div className="p-6">
                <p className="text-sm text-muted-foreground leading-relaxed text-center">
                  This bill is issued by LAWMA on behalf of the Lagos State Government by virtue of Section 18 of the Lagos Waste Management Authority Law Number 27, Vol. 40, laws of Lagos State 2007. Any person who fails or neglects to pay the tariff, fees or charges prescribed by the Lagos Waste Management Authority commits an offence and is liable on conviction to a fine or imprisonment.
                </p>
              </div>
            </div>
          </section>
        </div>
      </main>

      <footer className="relative bg-card border-t border-border content-auto" role="contentinfo" style={{ containIntrinsicSize: 'auto 800px' }}>
        <div className="max-w-7xl mx-auto px-4 py-10">
          <div className="grid lg:grid-cols-2 gap-10 sm:gap-12 lg:gap-8 items-center mb-8">
            <div ref={formRef} className="min-h-[24rem]">
              {formVisible ? (
                <Suspense fallback={<div className="h-96 bg-muted/20 rounded-xl" />}>
                  <ContactForm />
                </Suspense>
              ) : (
                <div className="h-96 bg-muted/20 rounded-xl" />
              )}
            </div>


            <div className="space-y-6 lg:self-center">
              <h3 className="text-xl md:text-2xl font-bold font-display text-foreground">Contact Details</h3>
              
              <address className="not-italic space-y-6">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-primary/10 rounded-lg flex items-center justify-center shrink-0">
                    <Phone className="h-5 w-5 text-primary" aria-hidden="true" />
                  </div>
                   <div>
                    <p className="text-xs text-muted-foreground">Contact</p>
                    <p className="font-medium text-foreground text-sm py-1"><a href="tel:08060799568" className="inline-block min-h-[28px] leading-7">08060799568</a></p>
                    <p className="font-medium text-foreground text-sm py-1"><a href="tel:08023123672" className="inline-block min-h-[28px] leading-7">08023123672</a></p>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-secondary/10 rounded-lg flex items-center justify-center">
                    <Mail className="h-5 w-5 text-secondary" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Email</p>
                    <p className="font-medium text-foreground"><a href="mailto:strathmoreglobalventures@gmail.com">strathmoreglobalventures@gmail.com</a></p>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-accent/10 rounded-lg flex items-center justify-center">
                    <MapPin className="h-5 w-5 text-accent" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Address</p>
                    <p className="font-medium text-foreground text-sm">93, Yaya Abatan, Ogba, Ikeja, Lagos</p>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-primary/10 rounded-lg flex items-center justify-center">
                    <Clock className="h-5 w-5 text-primary" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Support Hours</p>
                    <p className="font-medium text-foreground">Mon - Fri: 8AM - 5PM</p>
                  </div>
                </div>
              </address>

              <div ref={mapRef} className="rounded-xl overflow-hidden border border-border/50 shadow-sm min-h-[250px]">
                {mapVisible ? (
                  <iframe
                    src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3963.1234567890!2d3.3456789!3d6.6234567!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x103b9228f4b3d3d1%3A0x1234567890abcdef!2s93%20Yaya%20Abatan%20St%2C%20Ogba%2C%20Ikeja%2C%20Lagos!5e0!3m2!1sen!2sng!4v1234567890"
                    width="100%"
                    height="250"
                    style={{ border: 0 }}
                    allowFullScreen
                    loading="lazy"
                    referrerPolicy="no-referrer-when-downgrade"
                    title="Office Location - 93 Yaya Abatan, Ogba, Ikeja, Lagos"
                    className="w-full lg:h-[300px]"
                  />
                ) : (
                  <div className="w-full h-[250px] lg:h-[300px] bg-muted/30 flex items-center justify-center">
                    <MapPin className="h-8 w-8 text-muted-foreground/30" />
                  </div>
                )}
              </div>
              <a
                href="https://www.google.com/maps/dir/?api=1&destination=93+Yaya+Abatan+Street+Ogba+Ikeja+Lagos"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:text-primary/80 transition-colors mt-2"
              >
                <MapPin className="h-4 w-4" aria-hidden="true" />
                Get Directions
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>
          </div>

          <div className="border-t border-border pt-6 flex flex-col sm:flex-row items-center justify-between gap-3">
            <p className="text-muted-foreground text-center text-sm">
              © {new Date().getFullYear()} Lagos Waste Management Authority & Strathmore Global Ventures. All rights reserved.
            </p>
            <div className="flex items-center gap-4">
              <Link to="/privacy-policy" className="text-sm text-primary hover:underline">
                Privacy Policy
              </Link>
            </div>
          </div>
          <div className="flex items-center justify-center gap-1.5 pt-3 text-xs text-muted-foreground">
            <span>Built with</span>
            <svg className="w-3.5 h-3.5 text-rose-500 drop-shadow-sm" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>
            <span>by</span>
            <a href="https://silicontech.online" target="_blank" rel="noopener noreferrer" className="font-semibold bg-gradient-to-r from-primary to-emerald-600 bg-clip-text text-transparent hover:opacity-80 transition-opacity">Silicon Tech Solutions Limited</a>
          </div>
        </div>
      </footer>
      </div>
    </>
  );
};

export default Index;
