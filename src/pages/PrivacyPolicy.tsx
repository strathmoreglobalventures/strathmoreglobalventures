import { Link } from 'react-router-dom';
import { ArrowLeft, Shield, Lock, Eye, Database, UserCheck, Clock, Cookie, Mail, Phone, MapPin } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { useEffect } from 'react';
import Seo from '@/components/Seo';

const sections = [
  {
    icon: Eye,
    title: '1. Introduction',
    content: (
      <p className="text-muted-foreground leading-relaxed">
        Strathmore Global Ventures ("<strong className="text-foreground">SGV</strong>", "we", "us", or "our"), operating in official partnership with the Lagos Waste Management Authority ("<strong className="text-foreground">LAWMA</strong>"), maintains this waste disposal bill payment portal. This Privacy Policy governs how we collect, process, store, disclose, and protect your personal information in compliance with the Nigeria Data Protection Regulation (NDPR) 2019 and the Lagos State Data Protection Law.
      </p>
    ),
  },
  {
    icon: Database,
    title: '2. Information We Collect',
    content: (
      <div className="space-y-4">
        <p className="text-muted-foreground leading-relaxed">We collect and process the following categories of data:</p>
        <div className="grid gap-3">
          {[
            { label: 'Personal Identifiers', desc: 'Full name, title, email address, phone number, and WhatsApp number.' },
            { label: 'Financial Data', desc: 'Transaction records, payment amounts, virtual account details, and payment references. Card details are never stored — all card payments are processed via PCI-DSS compliant Paystack infrastructure.' },
            { label: 'Property Data', desc: 'Housing type, property classification, number of spaces, estate/street allocation, and billing address for accurate service delivery.' },
            { label: 'Technical Data', desc: 'Authentication timestamps, session identifiers, and device metadata collected to ensure platform security and service improvement.' },
          ].map((item) => (
            <div key={item.label} className="bg-muted/50 rounded-lg p-4 border border-border/50">
              <p className="font-semibold text-foreground text-sm mb-1">{item.label}</p>
              <p className="text-muted-foreground text-sm leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      </div>
    ),
  },
  {
    icon: Lock,
    title: '3. Legal Basis & Purpose of Processing',
    content: (
      <div className="space-y-3">
        <p className="text-muted-foreground leading-relaxed">We process your data under the following legal bases:</p>
        <ul className="text-muted-foreground space-y-2 ml-4">
          <li className="flex gap-2"><span className="text-primary font-bold">•</span><span><strong className="text-foreground">Contractual Necessity:</strong> Processing and reconciling waste disposal bill payments and generating billing statements.</span></li>
          <li className="flex gap-2"><span className="text-primary font-bold">•</span><span><strong className="text-foreground">Legal Obligation:</strong> Compliance with LAWMA regulations under Section 18 of the Lagos Waste Management Authority Law No. 27, Vol. 40, Laws of Lagos State 2007.</span></li>
          <li className="flex gap-2"><span className="text-primary font-bold">•</span><span><strong className="text-foreground">Legitimate Interest:</strong> Sending payment confirmations, bill notifications, account updates, and service improvements.</span></li>
          <li className="flex gap-2"><span className="text-primary font-bold">•</span><span><strong className="text-foreground">Consent:</strong> Where additional communications or optional features require your explicit consent.</span></li>
        </ul>
      </div>
    ),
  },
  {
    icon: UserCheck,
    title: '4. Data Sharing & Third Parties',
    content: (
      <div className="space-y-3">
        <p className="text-muted-foreground leading-relaxed">Your data may be shared with the following authorized parties under strict data processing agreements:</p>
        <div className="grid gap-3">
          {[
            { party: 'LAWMA', reason: 'Regulatory compliance and waste management service delivery as mandated by Lagos State law.' },
            { party: 'Paystack (Stripe)', reason: 'PCI-DSS Level 1 compliant payment processor for secure transaction facilitation and dedicated virtual account services.' },
            { party: 'Law Enforcement', reason: 'Only when compelled by valid legal process or to protect our legitimate legal interests.' },
          ].map((item) => (
            <div key={item.party} className="flex gap-3 items-start bg-muted/30 rounded-lg p-3 border border-border/30">
              <span className="bg-primary/10 text-primary text-xs font-bold px-2 py-1 rounded-md whitespace-nowrap mt-0.5">{item.party}</span>
              <p className="text-muted-foreground text-sm leading-relaxed">{item.reason}</p>
            </div>
          ))}
        </div>
        <p className="text-foreground font-medium text-sm mt-3 bg-primary/5 p-3 rounded-lg border border-primary/10">
          ✦ We do not sell, rent, or trade your personal information to any third party for marketing purposes.
        </p>
      </div>
    ),
  },
  {
    icon: Shield,
    title: '5. Data Security Measures',
    content: (
      <div className="space-y-3">
        <p className="text-muted-foreground leading-relaxed">We employ enterprise-grade security controls including:</p>
        <div className="grid sm:grid-cols-2 gap-3">
          {[
            'TLS 1.3 encrypted data transmission',
            'Row-level security (RLS) database policies',
            'Bcrypt password hashing with salting',
            'PCI-DSS compliant payment partners',
            'Regular security audits & penetration testing',
            'Automated session expiry & inactivity logout',
          ].map((measure) => (
            <div key={measure} className="flex items-center gap-2 text-sm text-muted-foreground">
              <Lock className="h-3.5 w-3.5 text-primary shrink-0" />
              <span>{measure}</span>
            </div>
          ))}
        </div>
      </div>
    ),
  },
  {
    icon: UserCheck,
    title: '6. Your Data Rights',
    content: (
      <div className="space-y-3">
        <p className="text-muted-foreground leading-relaxed">Under the NDPR and applicable law, you have the right to:</p>
        <ul className="text-muted-foreground space-y-2 ml-4">
          <li className="flex gap-2"><span className="text-primary font-bold">•</span><span><strong className="text-foreground">Access:</strong> View and download your personal data and billing history via your dashboard.</span></li>
          <li className="flex gap-2"><span className="text-primary font-bold">•</span><span><strong className="text-foreground">Rectification:</strong> Update your contact information (email, phone, WhatsApp) through the customer portal.</span></li>
          <li className="flex gap-2"><span className="text-primary font-bold">•</span><span><strong className="text-foreground">Portability:</strong> Request an export of your account data in standard formats.</span></li>
          <li className="flex gap-2"><span className="text-primary font-bold">•</span><span><strong className="text-foreground">Erasure:</strong> Request deletion of your data, subject to legal retention obligations.</span></li>
          <li className="flex gap-2"><span className="text-primary font-bold">•</span><span><strong className="text-foreground">Objection:</strong> Object to specific data processing activities where applicable.</span></li>
        </ul>
        <p className="text-muted-foreground text-sm">To exercise any right, contact us using the details in Section 10 below.</p>
      </div>
    ),
  },
  {
    icon: Clock,
    title: '7. Data Retention',
    content: (
      <p className="text-muted-foreground leading-relaxed">
        Active account data is retained for the duration of your service relationship. Payment and billing records are retained for a minimum of <strong className="text-foreground">six (6) years</strong> following the last transaction, in accordance with Nigerian financial regulations and tax law. Upon account closure, personal data not subject to mandatory retention is securely deleted or anonymized within 90 days.
      </p>
    ),
  },
  {
    icon: Cookie,
    title: '8. Cookies & Local Storage',
    content: (
      <p className="text-muted-foreground leading-relaxed">
        This portal uses <strong className="text-foreground">strictly necessary cookies</strong> and local storage for authentication, session management, and theme preference. We do not deploy third-party advertising trackers, analytics cookies, or cross-site tracking technologies.
      </p>
    ),
  },
  {
    icon: Shield,
    title: '9. Policy Updates',
    content: (
      <p className="text-muted-foreground leading-relaxed">
        We reserve the right to update this Privacy Policy to reflect changes in our practices, legal requirements, or service features. Material changes will be communicated via email notification or a prominent banner on the portal. Continued use of our services after changes constitutes acceptance of the revised policy.
      </p>
    ),
  },
];

const PrivacyPolicy = () => {
  useEffect(() => {
    const root = document.documentElement;
    const wasDark = root.classList.contains('dark');
    root.classList.remove('dark');
    return () => {
      const stored = localStorage.getItem('theme');
      if (stored === 'dark' || (wasDark && stored !== 'light')) {
        root.classList.add('dark');
      }
    };
  }, []);

  return (
    <>
      <Seo
        title="Privacy Policy | Strathmore Global Ventures"
        description="Read how Strathmore Global Ventures collects, protects, and processes customer data for LAWMA waste disposal billing and payments in Lagos."
        path="/privacy-policy"
      />
      <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="bg-card/95 backdrop-blur-sm border-b border-border shadow-sm sticky top-0 z-10">
        <div className="max-w-4xl mx-auto px-4 py-4 flex items-center gap-3">
          <Link to="/">
            <Button variant="ghost" size="icon" className="h-9 w-9">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
              <Shield className="h-4 w-4 text-primary" />
            </div>
            <div>
              <h1 className="font-bold text-base font-display leading-tight">Privacy Policy</h1>
              <p className="text-[10px] text-muted-foreground">Strathmore Global Ventures</p>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-8 sm:py-12">
        {/* Hero Card */}
        <Card className="mb-8 border-primary/20 bg-primary/5">
          <CardContent className="p-6 sm:p-8 text-center">
            <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-primary/10 flex items-center justify-center">
              <Shield className="h-7 w-7 text-primary" />
            </div>
            <h2 className="text-xl sm:text-2xl font-bold font-display text-foreground mb-2">
              Your Privacy Matters
            </h2>
            <p className="text-muted-foreground text-sm max-w-xl mx-auto leading-relaxed">
              Strathmore Global Ventures, in partnership with LAWMA, is committed to protecting your personal data. This policy outlines our practices in compliance with the Nigeria Data Protection Regulation (NDPR).
            </p>
            <Separator className="my-4 max-w-xs mx-auto" />
            <p className="text-xs text-muted-foreground">
              Effective Date: March 14, 2026 &nbsp;•&nbsp; Version 1.0
            </p>
          </CardContent>
        </Card>

        {/* Sections */}
        <div className="space-y-6">
          {sections.map((section, idx) => (
            <Card key={idx} className="border-border/50 hover:border-border transition-colors">
              <CardContent className="p-5 sm:p-6">
                <div className="flex items-start gap-3 mb-4">
                  <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center shrink-0 mt-0.5">
                    <section.icon className="h-4.5 w-4.5 text-primary" />
                  </div>
                  <h2 className="text-lg font-bold font-display text-foreground pt-1">{section.title}</h2>
                </div>
                {section.content}
              </CardContent>
            </Card>
          ))}

          {/* Contact Section */}
          <Card className="border-primary/20 bg-card">
            <CardContent className="p-5 sm:p-6">
              <div className="flex items-start gap-3 mb-4">
                <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center shrink-0 mt-0.5">
                  <Mail className="h-4.5 w-4.5 text-primary" />
                </div>
                <h2 className="text-lg font-bold font-display text-foreground pt-1">10. Contact & Data Protection Officer</h2>
              </div>
              <p className="text-muted-foreground leading-relaxed mb-4">
                For inquiries regarding this Privacy Policy, data access requests, or to exercise your rights under the NDPR, contact our Data Protection team:
              </p>
              <div className="grid sm:grid-cols-3 gap-3">
                <div className="flex items-center gap-2 bg-muted/40 rounded-lg p-3">
                  <Mail className="h-4 w-4 text-primary shrink-0" />
                  <div>
                    <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Email</p>
                    <p className="text-sm font-medium text-foreground">strathmoreglobalventures@gmail.com</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 bg-muted/40 rounded-lg p-3">
                  <Phone className="h-4 w-4 text-primary shrink-0" />
                  <div>
                    <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Phone</p>
                    <p className="text-sm font-medium text-foreground">08060799568, 08023123672</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 bg-muted/40 rounded-lg p-3">
                  <MapPin className="h-4 w-4 text-primary shrink-0" />
                  <div>
                    <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Office</p>
                    <p className="text-sm font-medium text-foreground">93 Yaya Abatan, Ogba, Lagos</p>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </main>

      <footer className="border-t border-border py-6 text-center">
        <p className="text-muted-foreground text-xs px-4">
          © {new Date().getFullYear()} Strathmore Global Ventures in partnership with Lagos Waste Management Authority. All rights reserved.
        </p>
      </footer>
      </div>
    </>
  );
};

export default PrivacyPolicy;
