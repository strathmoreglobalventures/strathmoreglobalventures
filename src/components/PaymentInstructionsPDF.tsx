import { escapeHtml } from '@/lib/escapeHtml';
import { toast } from 'sonner';
import { format } from 'date-fns';
import sgvLogo from '@/assets/sgv-logo-pdf.webp';
import lawmaLogo from '@/assets/lawma-logo-new.jpeg';
import lagosCoatOfArms from '@/assets/lagos-coat-of-arms-pdf.webp';

const PROCESSING_FEE = 200;

interface PropertySpace {
  category: string;
  property_type: string;
  units_occupied: number;
  price_per_unit?: number;
  custom_price?: number | null;
}

interface CustomerInfo {
  unique_id: number;
  full_name: string;
  email?: string | null;
  business_name?: string | null;
  paystack_dva_account_number?: string | null;
  paystack_dva_bank_name?: string | null;
  paystack_dva_account_name?: string | null;
  property_spaces?: PropertySpace[] | null;
  housing_numbers?: {
    number: string;
    streets?: {
      name: string;
      estates?: {
        name: string;
      };
    };
  };
  monthly_charge?: number;
}

let logoCache: { sgv: string; lawma: string; lagos: string } | null = null;

const toBase64 = (url: string): Promise<string> =>
  new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      c.getContext('2d')?.drawImage(img, 0, 0);
      resolve(c.toDataURL('image/png'));
    };
    img.onerror = () => resolve('');
    img.src = url;
  });

const getLogos = async () => {
  if (logoCache) return logoCache;
  const [sgv, lagos, lawma] = await Promise.all([toBase64(sgvLogo), toBase64(lagosCoatOfArms), toBase64(lawmaLogo)]);
  logoCache = { sgv, lawma, lagos };
  return logoCache;
};

export const generatePaymentInstructions = async (customer: CustomerInfo) => {
  toast.loading('Preparing payment instructions...', { id: 'payment-instructions' });

  const logos = await getLogos();
  const custId = customer.unique_id.toString().padStart(5, '0');
  const displayName = escapeHtml(customer.business_name || customer.full_name);
  const hasDVA = customer.paystack_dva_account_number && customer.paystack_dva_bank_name;

  // Build address
  const h = customer.housing_numbers;
  const fullAddress = h?.number && h?.streets?.name && h?.streets?.estates?.name
    ? escapeHtml(`No ${h.number}, ${h.streets.name} street, ${h.streets.estates.name} estate, Ifako-Ijaiye L. G. A, Lagos state, Nigeria.`)
    : 'Address not available';

  // Calculate monthly charge
  const spaces = (customer.property_spaces || []).filter(s => s.property_type?.toLowerCase() !== 'general');
  const monthlyCharge = customer.monthly_charge || spaces.reduce((sum, s) => {
    const price = s.custom_price ?? s.price_per_unit ?? 0;
    return sum + price * (s.units_occupied || 1);
  }, 0);
  const totalToPay = monthlyCharge + PROCESSING_FEE;

  const fmt = (n: number) => `₦${n.toLocaleString()}`;

  // Property breakdown rows
  const spaceRows = spaces.map(s => {
    const price = s.custom_price ?? s.price_per_unit ?? 0;
    const total = price * (s.units_occupied || 1);
    return `<tr><td style="padding:6px 8px;border-bottom:1px solid #e5e7eb;font-size:12px">${escapeHtml(s.category)} — ${escapeHtml(s.property_type)} (${escapeHtml(s.units_occupied)} unit${s.units_occupied > 1 ? 's' : ''})</td><td style="padding:6px 8px;border-bottom:1px solid #e5e7eb;font-size:12px;text-align:right;font-weight:700">${fmt(total)}</td></tr>`;
  }).join('');

  const html = `<!DOCTYPE html><html><head><title>Payment Guide - ${custId}</title><style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;padding:20px;background:#fff;color:#1f2937;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.page{max-width:560px;margin:0 auto;border:2px solid #16a34a;border-radius:14px;overflow:hidden}
.hdr{background:linear-gradient(135deg,#166534,#16a34a);padding:18px;text-align:center;color:#fff}
.hdr img{height:40px;border-radius:5px;background:#fff;padding:2px;margin:0 8px}
.hdr h1{font-size:18px;font-weight:800;margin-top:8px}
.hdr p{font-size:11px;opacity:.85}
.body{padding:22px}
.cust{background:#f0fdf4;border:2px solid #16a34a;border-radius:10px;padding:16px;text-align:center;margin-bottom:18px}
.cust .name{font-size:18px;font-weight:800;color:#166534}
.cust .addr{font-size:12px;color:#475569;margin:4px 0 8px;line-height:1.4}
.cust .id-label{font-size:10px;color:#6b7280;text-transform:uppercase;letter-spacing:1px}
.cust .id-val{font-size:24px;font-weight:900;color:#16a34a;font-family:monospace;letter-spacing:2px;background:#dcfce7;display:inline-block;padding:4px 16px;border-radius:6px;border:2px solid #86efac;margin-top:2px}
.tbl{width:100%;border-collapse:collapse;margin-bottom:14px}
.tot{background:#f0fdf4;border-radius:8px;padding:12px;margin-bottom:18px}
.tot-row{display:flex;justify-content:space-between;font-size:13px;padding:3px 0}
.tot-row.final{border-top:2px solid #16a34a;margin-top:6px;padding-top:8px;font-size:16px;font-weight:900;color:#16a34a}
.dva{background:linear-gradient(135deg,#f0fdf4,#dcfce7);border:2px solid #16a34a;border-radius:10px;padding:16px;margin-bottom:16px}
.dva h3{text-align:center;font-size:13px;font-weight:800;color:#166534;text-transform:uppercase;letter-spacing:1px;margin-bottom:10px}
.dva-r{display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #86efac;font-size:13px}
.dva-r:last-child{border:none}
.dva-r .lbl{color:#374151;font-weight:600}
.dva-r .val{font-weight:900;color:#166534;text-align:right}
.dva-r .acct{font-family:monospace;font-size:20px;letter-spacing:2px}
.web{background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:12px;text-align:center;margin-bottom:16px;font-size:12px;color:#374151;line-height:1.5}
.web b{color:#16a34a}
.notes{background:#fffbeb;border:1px solid #fcd34d;border-radius:8px;padding:12px;margin-bottom:14px;font-size:11px;color:#78716c;line-height:1.6}
.notes b{color:#92400e}
.ftr{background:linear-gradient(135deg,#166534,#16a34a);padding:12px;text-align:center;color:#fff;font-size:10px}
.ftr img{height:18px;border-radius:3px;vertical-align:middle;margin-right:6px}
@media print{body{padding:0}.page{border:none;border-radius:0}}
</style></head><body><div class="page">

<div class="hdr">
  ${logos.sgv ? `<img src="${logos.sgv}" alt="SGV"/>` : ''}${logos.lawma ? `<img src="${logos.lawma}" alt="LAWMA"/>` : ''}${logos.lagos ? `<img src="${logos.lagos}" alt="Lagos"/>` : ''}
  <h1>PAYMENT GUIDE</h1>
  <p>Lagos Waste Management Authority — Waste Collection</p>
</div>

<div class="body">
  <div class="cust">
    <div class="name">${displayName}</div>
    <div class="addr">${fullAddress}</div>
    <div class="id-label">Customer ID</div>
    <div class="id-val">${custId}</div>
  </div>

  ${spaceRows ? `<table class="tbl"><tr style="background:#f9fafb"><th style="text-align:left;padding:6px 8px;font-size:11px;color:#6b7280">Property Space</th><th style="text-align:right;padding:6px 8px;font-size:11px;color:#6b7280">Monthly</th></tr>${spaceRows}</table>` : ''}

  <div class="tot">
    <div class="tot-row"><span>Monthly Charge</span><span style="font-weight:700">${fmt(monthlyCharge)}</span></div>
    <div class="tot-row"><span>Processing Fee</span><span style="font-weight:700;color:#92400e">${fmt(PROCESSING_FEE)}</span></div>
    <div class="tot-row final"><span>Total to Pay</span><span>${fmt(totalToPay)}</span></div>
  </div>

  ${hasDVA ? `
  <div class="dva">
    <h3>🏦 Bank Transfer Details</h3>
    <div class="dva-r"><span class="lbl">Account Name</span><span class="val">${customer.paystack_dva_account_name ? escapeHtml(customer.paystack_dva_account_name) : displayName}</span></div>
    <div class="dva-r"><span class="lbl">Account Number</span><span class="val acct">${escapeHtml(customer.paystack_dva_account_number)}</span></div>
    <div class="dva-r"><span class="lbl">Bank</span><span class="val">${escapeHtml(customer.paystack_dva_bank_name)}</span></div>
  </div>
  <p style="text-align:center;font-size:12px;color:#166534;font-weight:600;margin-bottom:14px">Transfer <b>${fmt(totalToPay)}</b> to the account above. Payments are recorded automatically.</p>
  ` : ''}

  <div class="web">
    You can also pay online and view your payment history, receipts & statements at <b>sgvnigeria.com</b> using your Customer ID <b>${custId}</b>.
  </div>

  <div class="notes">
    <b>Notes:</b> Keep your Customer ID safe for future logins. For help, call <b>08060799568, 08023123672</b> or <b>08023123672</b>. Office: <b>93 Yaya Abatan, Ogba, Lagos</b>.
  </div>

  <p style="text-align:center;font-size:10px;color:#9ca3af">${format(new Date(), 'MMMM d, yyyy')}</p>
</div>

<div class="ftr">
  ${logos.sgv ? `<img src="${logos.sgv}" alt="SGV"/>` : ''}<span>Powered by Strathmore Global Ventures</span>
  <p style="margin-top:4px"><b>Thank you for keeping Lagos clean!</b></p>
  <p>© ${new Date().getFullYear()} LAWMA</p>
</div>

</div></body></html>`;

  const w = window.open('', '_blank', 'width=650,height=800');
  if (!w) {
    toast.error('Pop-up blocked. Please allow pop-ups and try again.', { id: 'payment-instructions' });
    return;
  }
  w.document.open();
  w.document.write(html);
  w.document.close();
  toast.success('Payment guide ready!', { id: 'payment-instructions' });
  setTimeout(() => { try { w.print(); } catch {} }, 300);
};
