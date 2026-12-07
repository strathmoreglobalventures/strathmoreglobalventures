import { ExternalLink, Sparkles } from 'lucide-react';
import siliconTechLogo from '@/assets/silicontech-logo.webp';

/**
 * Silicon Tech Solutions Limited — partner card.
 * Branding: near-black canvas with vibrant emerald accents, matching
 * silicontech.online. Uses the official Silicon Tech "S" mark.
 */
const SiliconTechPartnerCard = () => {
  return (
    <section
      aria-label="Silicon Tech Solutions Limited partnership"
      className="relative overflow-hidden rounded-2xl border border-emerald-500/20 bg-[#0a1512] text-slate-100 shadow-xl"
      style={{
        backgroundImage:
          'radial-gradient(1200px 400px at 10% -10%, rgba(16,185,129,0.18), transparent 60%), radial-gradient(600px 300px at 100% 110%, rgba(52,211,153,0.10), transparent 60%)',
      }}
    >
      {/* Subtle grid backdrop */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage:
            'linear-gradient(rgba(16,185,129,0.6) 1px, transparent 1px), linear-gradient(90deg, rgba(16,185,129,0.6) 1px, transparent 1px)',
          backgroundSize: '28px 28px',
        }}
      />

      <div className="relative p-5 sm:p-7">
        {/* Header: official logo + brand */}
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-3">
            <div className="relative flex h-12 w-12 items-center justify-center">
              <img
                src={siliconTechLogo}
                alt="Silicon Tech Solutions Limited logo"
                width={48}
                height={48}
                loading="lazy"
                decoding="async"
                className="h-12 w-12 rounded-lg object-contain"
              />
              <span className="absolute -inset-1 rounded-full bg-emerald-400/20 blur-xl -z-10" />
            </div>
            <div className="leading-tight">
              <div className="text-[15px] font-semibold tracking-tight text-white">
                Silicon Tech <span className="text-emerald-400">Solutions</span> Limited
              </div>
              <div className="text-[11px] uppercase tracking-[0.14em] text-emerald-300/80">
                Technology Partner
              </div>
            </div>
          </div>

          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-emerald-300">
            <Sparkles className="h-3 w-3" />
            Partner
          </span>
        </div>

        {/* Copy — professional tone */}
        <div className="space-y-3 text-[13.5px] leading-relaxed text-slate-300">
          <p>
            This platform was designed, developed and is actively maintained by{' '}
            <span className="font-semibold text-white">Silicon Tech Solutions Limited</span>{' '}
            in partnership with{' '}
            <span className="text-emerald-300">Strathmore Global Ventures</span>. We deliver
            enterprise-grade digital solutions including corporate websites, custom web
            applications, e-commerce platforms, booking systems and secure payment integrations
            for businesses, schools and institutions.
          </p>
          <p className="text-slate-200">
            If you know an organisation that could benefit from our services, kindly refer them to
            us. Upon successful contract execution and project delivery, you will receive a{' '}
            <span className="font-semibold text-emerald-300">referral commission</span> based on
            the contract value.
          </p>
          <p className="text-xs text-slate-400">
            To make a referral or request a consultation, please send us a message via our
            website.
          </p>
        </div>

        {/* CTA */}
        <div className="mt-5">
          <a
            href="https://silicontech.online"
            target="_blank"
            rel="noopener noreferrer"
            className="group inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-[#052e22] shadow-[0_8px_24px_-8px_rgba(16,185,129,0.6)] transition-all hover:bg-emerald-400 hover:shadow-[0_10px_28px_-6px_rgba(16,185,129,0.75)]"
          >
            Learn More
            <ExternalLink className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
          </a>
        </div>
      </div>
    </section>
  );
};

export default SiliconTechPartnerCard;
