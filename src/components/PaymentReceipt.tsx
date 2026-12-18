import { escapeHtml } from '@/lib/escapeHtml';
import { useState } from 'react';
import { format } from 'date-fns';
import { Receipt, CheckCircle2, Clock, RotateCcw, Download, X, Printer, MapPin, Loader2, Sparkles, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { Progress } from '@/components/ui/progress';
import { toast } from 'sonner';

import sgvLogo from '@/assets/sgv-logo-receipt.webp';
import lawmaLogo from '@/assets/lawma-logo-receipt.webp';
import lagosCoatOfArms from '@/assets/lagos-coat-of-arms-receipt.webp';

const PROCESSING_FEE = 200;
const VERIFY_BASE_URL = 'https://sgvnigeria.com/verify-receipt';
const LGA_SUFFIX = 'Ifako-Ijaiye L. G. A, Lagos state, Nigeria.';

// Normalises any legacy address tail so that every address ends with the official LGA suffix.
const withLga = (address?: string) => {
  if (!address) return '';
  let clean = address.trim().replace(/[.,\s]+$/, '');
  const tailPattern = /,\s*(ifako[-\s]?ij[a-z]*\s*,?\s*(l\.?\s*g\.?\s*a\.?)?|l\.?\s*g\.?\s*a\.?|ogba|lagos state|lagos|nigeria)\s*\.?$/i;
  let previous = '';
  while (previous !== clean) {
    previous = clean;
    clean = clean.replace(tailPattern, '').replace(/[.,\s]+$/, '');
  }
  clean = clean.replace(/\bEstate\b/g, 'estate').replace(/\bStreet\b/g, 'street');
  return `${clean}, ${LGA_SUFFIX}`;
};

export interface ReceiptCoveredMonth {
  month: string;
  label: string;
  amount: number;
  status?: string;
}

export interface ReceiptOutstandingMonth {
  month: string;
  label: string;
  outstanding: number;
}

interface PaymentReceiptProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  payment: {
    id: string;
    amount: number;
    status: string;
    created_at: string;
    paid_at: string | null;
    refunded_at: string | null;
    paystack_reference?: string | null;
    verify_token?: string | null;
    allocation_months?: ReceiptCoveredMonth[] | null;
    remaining_months?: ReceiptOutstandingMonth[] | null;
  };
  customerName?: string;
  customerEmail?: string;
  customerId?: number;
  customerAddress?: string;
  balanceBefore?: number;
  balanceAfter?: number;
  lastPaymentDate?: string | null;
  creditBalance?: number;
}

const toBase64 = (url: string): Promise<string> => {
  return new Promise((resolve) => {
    if (url.startsWith('data:')) {
      resolve(url);
      return;
    }
    const img = new Image();
    if (url.startsWith('http') && !url.startsWith(window.location.origin)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve('');
      }
    };
    img.onerror = () => resolve('');
    img.src = url;
  });
};

const PaymentReceipt = ({
  open,
  onOpenChange,
  payment,
  customerName,
  customerEmail,
  customerId,
  customerAddress,
  balanceBefore,
  balanceAfter,
  lastPaymentDate,
  creditBalance,
}: PaymentReceiptProps) => {
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [downloadStage, setDownloadStage] = useState('');
  const [isDownloading, setIsDownloading] = useState(false);

  const totalPaid = payment.amount + PROCESSING_FEE;
  const creditedAmount = payment.amount;
  const fullAddress = withLga(customerAddress);

  // Raw allocations from DB
  const rawCovered: ReceiptCoveredMonth[] = Array.isArray(payment.allocation_months) ? payment.allocation_months : [];
  const totalAllocated = rawCovered.reduce((sum, m) => sum + Number(m.amount || 0), 0);
  const unallocatedDifference = creditedAmount > totalAllocated ? creditedAmount - totalAllocated : 0;

  // Guarantee 100% of the credited amount is accounted for
  const coveredMonths: ReceiptCoveredMonth[] = [...rawCovered];
  if (unallocatedDifference > 0 && !coveredMonths.some((m) => m.month === 'credit')) {
    coveredMonths.push({
      month: 'credit',
      label: 'Credit Balance (Advance for Future Bills)',
      amount: unallocatedDifference,
      status: 'credit',
    });
  }

  const outstandingMonths: ReceiptOutstandingMonth[] = Array.isArray(payment.remaining_months) ? payment.remaining_months : [];

  const refDate = payment.paid_at ?? payment.created_at;
  const receiptId = `SGV-${format(new Date(refDate), 'yyyy')}-${payment.id.slice(0, 6).toUpperCase()}`;
  const verifyUrl = payment.verify_token ? `${VERIFY_BASE_URL}/${payment.verify_token}` : null;

  const getReceiptFilename = () => {
    const dateStr = payment.paid_at
      ? format(new Date(payment.paid_at), 'yyyyMMdd')
      : format(new Date(payment.created_at), 'yyyyMMdd');
    const custId = customerId?.toString().padStart(5, '0') || 'UNKNOWN';
    return `Receipt_${custId}_${dateStr}.pdf`;
  };

  const getPaymentChannel = () => {
    if (!payment.paystack_reference) return 'Unknown';
    if (payment.paystack_reference.startsWith('DVA_')) return 'Virtual Account';
    if (payment.paystack_reference.startsWith('BILL_')) return 'Paystack Checkout';
    if (payment.paystack_reference.startsWith('pay_')) return 'Paystack Direct';
    if (payment.paystack_reference.startsWith('ADV_')) return 'Advance Payment';
    return 'Paystack';
  };

  const handlePrint = () => {
    window.print();
  };

  const updateDownloadStage = (stage: string, progress: number) => {
    setDownloadStage(stage);
    setDownloadProgress(progress);
  };

  const handleDownloadPDF = async () => {
    setIsDownloading(true);
    updateDownloadStage('Preparing receipt assets…', 12);
    toast.loading('Preparing receipt…', { id: 'download-receipt' });

    try {
      const [sgvB64, lagosB64, lawmaB64, qrB64] = await Promise.all([
        toBase64(sgvLogo),
        toBase64(lagosCoatOfArms),
        toBase64(lawmaLogo),
        verifyUrl
          ? import('qrcode').then((m) =>
              m.toDataURL(verifyUrl, { margin: 1, width: 220, errorCorrectionLevel: 'M', color: { dark: '#166534', light: '#ffffff' } })
            ).catch(() => '')
          : Promise.resolve(''),
      ]);

      updateDownloadStage('Rendering receipt layout…', 38);

      const statusConfig = getStatusConfig();
      const filename = getReceiptFilename();

      const htmlContent = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${escapeHtml(filename)}</title><style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;padding:30px;background:#fff;color:#1f2937;-webkit-print-color-adjust:exact;print-color-adjust:exact;-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;text-rendering:optimizeLegibility}
.receipt{max-width:440px;margin:0 auto;border:2px solid #16a34a;border-radius:16px;overflow:hidden;position:relative}
.watermark{position:absolute;inset:0;pointer-events:none;z-index:0;display:flex;align-items:center;justify-content:center;overflow:hidden}
.watermark-inner{transform:rotate(-28deg);font-size:38px;font-weight:900;color:#16a34a;opacity:0.06;letter-spacing:6px;white-space:nowrap;line-height:1.8;text-align:center}
.header-bar,.body-content,.footer-bar{position:relative;z-index:1}
.header-bar{background:linear-gradient(135deg,#166534,#16a34a);padding:20px;text-align:center;color:#fff}
.logos{display:flex;justify-content:center;align-items:center;gap:16px;margin-bottom:12px}
.logos img{height:40px;width:auto;border-radius:4px;background:#fff;padding:2px}
.header-bar h2{font-size:18px;font-weight:700;letter-spacing:0.5px}
.header-bar p{font-size:11px;opacity:0.9;margin-top:2px}
.body-content{padding:24px}
.status-banner{padding:16px;border-radius:10px;text-align:center;margin-bottom:20px;background:${statusConfig.bgHex};border:2px solid ${statusConfig.borderHex}}
.status-label{font-size:18px;font-weight:700;color:${statusConfig.textHex}}
.status-date{font-size:11px;color:#6b7280;margin-top:4px}
.amount-section{margin:20px 0;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:10px;padding:16px}
.amount-row{display:flex;justify-content:space-between;padding:5px 0;font-size:13px}
.amount-row.total{font-size:16px;font-weight:800;color:#16a34a;border-top:2px solid #86efac;margin-top:6px;padding-top:10px}
.amount-label{color:#6b7280}
.amount-value{font-weight:600;text-align:right}
.divider{height:1px;background:linear-gradient(90deg,transparent,#16a34a40,transparent);margin:16px 0}
.details{margin:16px 0}
.detail-row{display:flex;justify-content:space-between;padding:6px 0;font-size:13px}
.detail-label{color:#6b7280}
.detail-value{font-weight:600;text-align:right;max-width:55%}
.address-row{padding:8px 0}
.address-label{color:#6b7280;font-size:13px}
.address-value{font-weight:600;font-size:13px;margin-top:2px}
.balance-section{background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:12px;margin:12px 0}
.balance-row{display:flex;justify-content:space-between;padding:4px 0;font-size:12px}
.verify-section{margin:16px 0;padding:14px;border:1.5px dashed #16a34a;border-radius:10px;background:#f0fdf4;display:flex;gap:12px;align-items:center}
.verify-qr{width:96px;height:96px;flex-shrink:0;background:#fff;padding:4px;border-radius:6px;border:1px solid #bbf7d0}
.verify-qr img{width:100%;height:100%;display:block}
.verify-text{font-size:10px;line-height:1.4;color:#166534}
.verify-text strong{display:block;font-size:11px;color:#14532d;margin-bottom:3px}
.verify-text .rid{font-family:monospace;font-size:10px;color:#166534;font-weight:700;margin-top:4px;word-break:break-all}
.footer-bar{background:linear-gradient(135deg,#166534,#16a34a);padding:14px;text-align:center;color:#fff;font-size:10px}
.footer-bar p{margin:2px 0}
</style></head><body><div class="receipt">
<div class="watermark"><div class="watermark-inner">LAWMA&nbsp;PSP&nbsp;CERTIFIED<br/>LAWMA&nbsp;PSP&nbsp;CERTIFIED<br/>LAWMA&nbsp;PSP&nbsp;CERTIFIED</div></div>
<div class="header-bar">
<div class="logos">
${sgvB64 ? `<img src="${sgvB64}" alt="SGV"/>` : ''}
${lawmaB64 ? `<img src="${lawmaB64}" alt="LAWMA"/>` : ''}
${lagosB64 ? `<img src="${lagosB64}" alt="Lagos"/>` : ''}
</div>
<h2>PAYMENT RECEIPT</h2>
<p>Lagos Waste Management Authority</p>
</div>
<div class="body-content">
<div class="status-banner">
<div class="status-label">${statusConfig.label}</div>
<div class="status-date">${
        payment.status === 'paid' && payment.paid_at
          ? format(new Date(payment.paid_at), 'MMM d, yyyy • h:mm a')
          : payment.status === 'refunded' && payment.refunded_at
            ? format(new Date(payment.refunded_at), 'MMM d, yyyy • h:mm a')
            : format(new Date(payment.created_at), 'MMM d, yyyy • h:mm a')
      }</div>
</div>
<div class="amount-section">
<div class="amount-row total" style="border-top:none;margin-top:0;padding-top:0">
<span>Total Amount Paid</span>
<span>₦${totalPaid.toLocaleString()}</span>
</div>
<div class="amount-row">
<span class="amount-label">Transaction Fee</span>
<span class="amount-value" style="color:#92400e">₦${PROCESSING_FEE.toLocaleString()}</span>
</div>
<div class="amount-row">
<span class="amount-label">Amount Credited</span>
<span class="amount-value" style="color:#16a34a;font-weight:700">₦${creditedAmount.toLocaleString()}</span>
</div>
</div>
${balanceBefore != null || balanceAfter != null ? `
<div class="balance-section">
<div style="font-size:11px;font-weight:600;color:#374151;margin-bottom:6px;text-transform:uppercase;letter-spacing:0.5px">Account Balance</div>
${balanceBefore != null ? `<div class="balance-row"><span style="color:#6b7280">Balance Before Payment</span><span style="font-weight:600;color:${balanceBefore > 0 ? '#dc2626' : '#6b7280'}">₦${balanceBefore.toLocaleString()}</span></div>` : ''}
${balanceAfter != null ? `<div class="balance-row"><span style="color:#6b7280">Balance After Payment</span><span style="font-weight:600;color:#16a34a">₦${Math.max(0, balanceAfter).toLocaleString()}</span></div>` : ''}
${balanceAfter != null ? `<div class="balance-row" style="margin-top:4px;padding-top:4px;border-top:1px solid #e2e8f0"><span style="color:${balanceAfter > 0 ? '#dc2626' : '#16a34a'};font-weight:600">Remaining Balance to Pay</span><span style="font-weight:700;color:${balanceAfter > 0 ? '#dc2626' : '#16a34a'}">₦${Math.max(0, balanceAfter).toLocaleString()}</span></div>` : ''}
${lastPaymentDate ? `<div class="balance-row"><span style="color:#6b7280">Previous Payment Date</span><span style="font-weight:500">${format(new Date(lastPaymentDate), 'MMM d, yyyy')}</span></div>` : ''}
<div class="balance-row" style="margin-top:4px;padding-top:4px;border-top:1px solid #e2e8f0"><span style="color:#6b7280">Credit Balance</span><span style="font-weight:700;color:${creditBalance != null && creditBalance > 0 ? '#16a34a' : '#6b7280'}">₦${(creditBalance ?? 0).toLocaleString()}</span></div>
</div>` : ''}
${coveredMonths.length ? `<div class="balance-section" style="border-color:#bbf7d0;background:#f0fdf4">
<div style="font-size:11px;font-weight:700;color:#166534;margin-bottom:6px;text-transform:uppercase;letter-spacing:0.5px">Payment Allocation & Month(s) Covered</div>
${coveredMonths.map((m) => `<div class="balance-row"><span style="color:${m.status === 'credit' ? '#15803d' : '#374151'};font-weight:${m.status === 'credit' ? '600' : '400'}">${escapeHtml(m.label)}${m.status === 'partial' ? ' (part payment)' : ''}${m.status === 'credit' ? ' (advance credit)' : ''}</span><span style="font-weight:700;color:${m.status === 'credit' ? '#15803d' : '#166534'}">₦${Number(m.amount).toLocaleString()}</span></div>`).join('')}
</div>` : ''}
${outstandingMonths.length ? `<div class="balance-section" style="border-color:#fde68a;background:#fffbeb">
<div style="font-size:11px;font-weight:700;color:#92400e;margin-bottom:6px;text-transform:uppercase;letter-spacing:0.5px">Month(s) Still Outstanding</div>
${outstandingMonths.map((m) => `<div class="balance-row"><span style="color:#374151">${escapeHtml(m.label)}</span><span style="font-weight:700;color:#b45309">₦${Number(m.outstanding).toLocaleString()}</span></div>`).join('')}
</div>` : ''}
<div class="divider"></div>
<div class="details">
${customerName ? `<div class="detail-row"><span class="detail-label">Customer</span><span class="detail-value">${escapeHtml(customerName)}</span></div>` : ''}
${customerId ? `<div class="detail-row"><span class="detail-label">Customer ID</span><span class="detail-value">${customerId.toString().padStart(5, '0')}</span></div>` : ''}
${customerEmail ? `<div class="detail-row"><span class="detail-label">Email</span><span class="detail-value">${escapeHtml(customerEmail)}</span></div>` : ''}
${fullAddress ? `<div class="address-row"><div class="address-label">Address</div><div class="address-value">${escapeHtml(fullAddress)}</div></div>` : ''}
<div class="detail-row"><span class="detail-label">Transaction ID</span><span class="detail-value" style="font-family:monospace">${payment.id.slice(0, 8).toUpperCase()}</span></div>
${payment.paystack_reference ? `<div class="detail-row"><span class="detail-label">Reference</span><span class="detail-value" style="font-family:monospace;font-size:10px">${escapeHtml(payment.paystack_reference.slice(0, 20))}...</span></div>` : ''}
<div class="detail-row"><span class="detail-label">Channel</span><span class="detail-value">${getPaymentChannel()}</span></div>
<div class="detail-row"><span class="detail-label">Created</span><span class="detail-value">${format(new Date(payment.created_at), 'MMM d, yyyy')}</span></div>
${payment.paid_at ? `<div class="detail-row"><span class="detail-label">Paid</span><span class="detail-value">${format(new Date(payment.paid_at), 'MMM d, yyyy • h:mm a')}</span></div>` : ''}
<div class="detail-row"><span class="detail-label">Receipt ID</span><span class="detail-value" style="font-family:monospace;color:#166534;font-weight:700">${receiptId}</span></div>
</div>
${qrB64 ? `<div class="verify-section">
<div class="verify-qr"><img src="${qrB64}" alt="Verify QR"/></div>
<div class="verify-text"><strong>Verify this receipt</strong>Scan the QR code with any phone, or visit sgvnigeria.com/verify-receipt and enter the Receipt ID.<div class="rid">${receiptId}</div></div>
</div>` : `<div class="verify-section"><div class="verify-text"><strong>Verify this receipt manually</strong>Visit sgvnigeria.com/verify-receipt and enter Receipt ID:<div class="rid">${receiptId}</div></div></div>`}
</div>
<div class="footer-bar">
<div style="display:flex;align-items:center;justify-content:center;gap:8px;margin-bottom:4px">
${sgvB64 ? `<img src="${sgvB64}" alt="SGV" style="height:20px;width:auto;border-radius:4px"/>` : ''}
<span>Powered by Strathmore Global Ventures Payment System</span>
</div>
<p><strong>Thank you for your payment!</strong></p>
<p>© ${new Date().getFullYear()} Lagos Waste Management Authority • Keeping Lagos Clean</p>
</div>
</div></body></html>`;

      const parser = new DOMParser();
      const parsed = parser.parseFromString(htmlContent, 'text/html');
      const styleContent = parsed.querySelector('style')?.textContent ?? '';
      const bodyContent = parsed.body.innerHTML;

      const host = document.createElement('div');
      host.style.position = 'fixed';
      host.style.left = '-10000px';
      host.style.top = '0';
      host.style.width = '520px';
      host.style.background = '#ffffff';
      host.style.zIndex = '-1';
      host.innerHTML = `<style>${styleContent}</style><div id="receipt-pdf-root">${bodyContent}</div>`;

      document.body.appendChild(host);
      updateDownloadStage('Capturing high-resolution receipt…', 66);

      try {
        const receiptRoot = host.querySelector('#receipt-pdf-root') as HTMLElement | null;
        if (!receiptRoot) throw new Error('Receipt root not found');

        const renderScale = 3;

        const { default: html2canvas } = await import('html2canvas');
        const canvas = await html2canvas(receiptRoot, {
          scale: renderScale,
          useCORS: true,
          logging: false,
          backgroundColor: '#ffffff',
        });

        updateDownloadStage('Finalizing PDF download…', 88);

        const imageData = canvas.toDataURL('image/jpeg', 0.92);
        const { jsPDF } = await import('jspdf');
        const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4', compress: true });

        const pageWidth = pdf.internal.pageSize.getWidth();
        const pageHeight = pdf.internal.pageSize.getHeight();
        const imageWidth = pageWidth;
        const imageHeight = (canvas.height * imageWidth) / canvas.width;

        let remainingHeight = imageHeight;
        let yOffset = 0;

        pdf.addImage(imageData, 'JPEG', 0, yOffset, imageWidth, imageHeight, undefined, 'FAST');
        remainingHeight -= pageHeight;

        while (remainingHeight > 0) {
          yOffset = remainingHeight - imageHeight;
          pdf.addPage();
          pdf.addImage(imageData, 'JPEG', 0, yOffset, imageWidth, imageHeight, undefined, 'FAST');
          remainingHeight -= pageHeight;
        }

        updateDownloadStage('Receipt ready', 100);
        pdf.save(filename);
        toast.success('Receipt downloaded instantly.', { id: 'download-receipt' });
      } finally {
        if (host.parentNode) {
          host.parentNode.removeChild(host);
        }
      }
    } catch (error) {
      console.error('PDF generation failed:', error);
      toast.error('Failed to generate receipt. Please try again.', { id: 'download-receipt' });
    } finally {
      window.setTimeout(() => {
        setIsDownloading(false);
        setDownloadProgress(0);
        setDownloadStage('');
      }, 700);
    }
  };

  const getStatusConfig = () => {
    switch (payment.status) {
      case 'paid':
        return {
          icon: CheckCircle2,
          color: 'text-primary',
          bgColor: 'bg-primary/15',
          borderColor: 'border-primary/30',
          bgHex: '#dcfce7',
          borderHex: '#86efac',
          textHex: '#16a34a',
          label: 'Payment Successful',
        };
      case 'refunded':
        return {
          icon: RotateCcw,
          color: 'text-destructive',
          bgColor: 'bg-destructive/15',
          borderColor: 'border-destructive/30',
          bgHex: '#fee2e2',
          borderHex: '#fca5a5',
          textHex: '#dc2626',
          label: 'Refunded',
        };
      default:
        return {
          icon: Clock,
          color: 'text-warning',
          bgColor: 'bg-warning/15',
          borderColor: 'border-warning/30',
          bgHex: '#fef3c7',
          borderHex: '#fcd34d',
          textHex: '#d97706',
          label: 'Pending',
        };
    }
  };

  const statusConfig = getStatusConfig();
  const StatusIcon = statusConfig.icon;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[calc(100vw-1rem)] sm:max-w-md border-primary/30 bg-card p-0 print:border-none print:shadow-none max-h-[calc(100vh-2rem)] flex flex-col">
        <DialogHeader className="p-3 sm:p-6 pb-0 sm:pb-0 shrink-0">
          <DialogTitle className="flex items-center gap-2 font-display text-primary">
            <Receipt className="h-5 w-5" />
            Payment Receipt
          </DialogTitle>
        </DialogHeader>

        <div
          id="receipt-content"
          className="space-y-5 overflow-y-auto overscroll-contain px-3 sm:px-6 pb-3 sm:pb-6 pt-2 flex-1 min-h-0"
        >
          <div className="flex items-center justify-center gap-4 py-2">
            <img src={sgvLogo} alt="SGV" className="h-10 w-auto rounded" />
            <img src={lawmaLogo} alt="LAWMA" className="h-10 w-auto rounded" />
            <img src={lagosCoatOfArms} alt="Lagos" className="h-10 w-auto" />
          </div>

          <div className={`overflow-hidden rounded-2xl border ${statusConfig.borderColor} ${statusConfig.bgColor}`}>
            <div className="bg-gradient-to-r from-primary/10 via-background/40 to-secondary/10 p-4">
              <div className="flex items-center justify-center gap-3">
                <StatusIcon className={`h-7 w-7 ${statusConfig.color}`} />
                <div className="text-center">
                  <p className={`text-lg font-bold ${statusConfig.color}`}>
                    {statusConfig.label}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {payment.status === 'paid' && payment.paid_at
                      ? format(new Date(payment.paid_at), 'MMM d, yyyy • h:mm a')
                      : payment.status === 'refunded' && payment.refunded_at
                        ? format(new Date(payment.refunded_at), 'MMM d, yyyy • h:mm a')
                        : format(new Date(payment.created_at), 'MMM d, yyyy • h:mm a')}
                  </p>
                </div>
              </div>
            </div>

            {isDownloading && (
              <div className="border-t border-border/50 bg-background/80 p-4 animate-fade-in">
                <div className="mb-2 flex items-center justify-between gap-3 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-medium text-primary">
                    <Sparkles className="h-3.5 w-3.5" />
                    {downloadStage}
                  </span>
                  <span className="font-semibold text-secondary">{downloadProgress}%</span>
                </div>
                <Progress value={downloadProgress} className="h-2.5 bg-muted" />
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-primary/15 bg-gradient-to-br from-primary/5 via-background to-secondary/5 p-4 shadow-sm">
            <div className="flex justify-between items-center">
              <span className="text-sm font-bold text-primary">Total Amount Paid</span>
              <span className="text-2xl font-bold font-display text-primary">
                ₦{totalPaid.toLocaleString()}
              </span>
            </div>
            <Separator className="my-3 bg-primary/20" />
            <div className="flex justify-between items-center text-sm">
              <span className="text-muted-foreground">Transaction Fee</span>
              <span className="font-medium text-secondary">₦{PROCESSING_FEE.toLocaleString()}</span>
            </div>
            <div className="mt-2 flex justify-between items-center text-sm">
              <span className="text-muted-foreground">Amount Credited</span>
              <span className="font-bold text-primary">₦${creditedAmount.toLocaleString()}</span>
            </div>
          </div>

          {(balanceBefore != null || balanceAfter != null) && (
            <div className="rounded-2xl border border-border/50 bg-muted/30 p-4 space-y-2">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Account Balance</p>
              {balanceBefore != null && (
                <div className="flex justify-between items-center text-sm">
                  <span className="text-muted-foreground">Before Payment</span>
                  <span className={balanceBefore > 0 ? "font-semibold text-destructive" : "font-semibold text-muted-foreground"}>
                    ₦{balanceBefore.toLocaleString()}
                  </span>
                </div>
              )}
              {balanceAfter != null && (
                <div className="flex justify-between items-center text-sm">
                  <span className="text-muted-foreground">After Payment</span>
                  <span className="font-semibold text-primary">₦{Math.max(0, balanceAfter).toLocaleString()}</span>
                </div>
              )}
              {balanceAfter != null && balanceAfter > 0 ? (
                <div className="flex justify-between items-center text-sm pt-2 border-t border-border/30">
                  <span className="font-semibold text-destructive">Remaining Balance to Pay</span>
                  <span className="font-bold text-destructive">₦{balanceAfter.toLocaleString()}</span>
                </div>
              ) : balanceAfter != null ? (
                <div className="flex justify-between items-center text-sm pt-2 border-t border-border/30">
                  <span className="font-semibold text-primary">Remaining Balance to Pay</span>
                  <span className="font-bold text-primary">₦0</span>
                </div>
              ) : null}
              {lastPaymentDate && (
                <div className="flex justify-between items-center text-sm">
                  <span className="text-muted-foreground">Previous Payment</span>
                  <span className="font-medium">{format(new Date(lastPaymentDate), 'MMM d, yyyy')}</span>
                </div>
              )}
              <div className="flex justify-between items-center text-sm pt-2 border-t border-border/30">
                <span className="text-muted-foreground">Credit Balance</span>
                <span className={creditBalance != null && creditBalance > 0 ? 'font-bold text-primary' : 'font-bold text-muted-foreground'}>
                  ₦{(creditBalance ?? 0).toLocaleString()}
                </span>
              </div>
            </div>
          )}

          {coveredMonths.length > 0 && (
            <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 space-y-1.5">
              <p className="text-xs font-bold uppercase tracking-wide text-primary">Payment Allocation & Month(s) Covered</p>
              {coveredMonths.map((m) => (
                <div key={m.month} className="flex items-center justify-between text-sm">
                  <span className={m.status === 'credit' ? 'font-medium text-emerald-700 dark:text-emerald-400' : 'text-muted-foreground'}>
                    {m.label}{m.status === 'partial' ? ' (part payment)' : ''}{m.status === 'credit' ? ' (advance credit)' : ''}
                  </span>
                  <span className={m.status === 'credit' ? 'font-bold text-emerald-700 dark:text-emerald-400' : 'font-semibold text-primary'}>
                    ₦{Number(m.amount).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}

          {outstandingMonths.length > 0 && (
            <div className="rounded-lg border border-destructive/20 bg-destructive/5 p-3 space-y-1.5">
              <p className="text-xs font-bold uppercase tracking-wide text-destructive">Month(s) Still Outstanding</p>
              {outstandingMonths.map((m) => (
                <div key={m.month} className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">{m.label}</span>
                  <span className="font-semibold text-destructive">₦{Number(m.outstanding).toLocaleString()}</span>
                </div>
              ))}
            </div>
          )}

          <Separator className="bg-primary/20" />

          <div className="space-y-2.5">
            {customerName && (
              <div className="flex justify-between items-center">
                <span className="text-sm text-muted-foreground">Customer</span>
                <span className="text-sm font-semibold text-foreground">{customerName}</span>
              </div>
            )}
            {customerId && (
              <div className="flex justify-between items-center">
                <span className="text-sm text-muted-foreground">Customer ID</span>
                <span className="text-sm font-semibold font-mono text-secondary">{customerId.toString().padStart(5, '0')}</span>
              </div>
            )}
            {customerEmail && (
              <div className="flex justify-between items-center">
                <span className="text-sm text-muted-foreground">Email</span>
                <span className="text-sm font-medium text-foreground">{customerEmail}</span>
              </div>
            )}
            {fullAddress && (
              <div className="pt-1">
                <div className="mb-1 flex items-center gap-1.5 text-sm text-muted-foreground">
                  <MapPin className="h-3.5 w-3.5" />
                  Address
                </div>
                <p className="pl-5 text-sm font-semibold text-foreground">{fullAddress}</p>
              </div>
            )}
            <Separator className="bg-border/50" />
            <div className="flex justify-between items-center">
              <span className="text-sm text-muted-foreground">Transaction ID</span>
              <span className="text-xs font-mono text-muted-foreground">
                {payment.id.slice(0, 8).toUpperCase()}
              </span>
            </div>
            {payment.paystack_reference && (
              <div className="flex justify-between items-center gap-3">
                <span className="text-sm text-muted-foreground">Reference</span>
                <span className="max-w-[150px] truncate text-xs font-mono text-muted-foreground">
                  {payment.paystack_reference}
                </span>
              </div>
            )}
            <div className="flex justify-between items-center">
              <span className="text-sm text-muted-foreground">Channel</span>
              <Badge variant="outline" className="border-primary/30 bg-primary/5 text-primary">
                {getPaymentChannel()}
              </Badge>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-sm text-muted-foreground">Created</span>
              <span className="text-sm text-foreground">{format(new Date(payment.created_at), 'MMM d, yyyy')}</span>
            </div>
            {payment.paid_at && (
              <div className="flex justify-between items-center">
                <span className="text-sm text-muted-foreground">Paid</span>
                <span className="text-sm text-foreground">{format(new Date(payment.paid_at), 'MMM d, yyyy')}</span>
              </div>
            )}
            {payment.refunded_at && (
              <div className="flex justify-between items-center">
                <span className="text-sm text-muted-foreground">Refunded</span>
                <span className="text-sm text-foreground">{format(new Date(payment.refunded_at), 'MMM d, yyyy')}</span>
              </div>
            )}
          </div>

          <Separator className="bg-primary/20" />

          <div className="rounded-xl border-2 border-dashed border-primary/40 bg-primary/5 p-3 text-center">
            <div className="flex items-center justify-center gap-1.5 text-xs font-semibold text-primary">
              <ShieldCheck className="h-3.5 w-3.5" />
              Verifiable Receipt
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Receipt ID: <span className="font-mono font-bold text-primary">{receiptId}</span>
            </p>
            {verifyUrl && (
              <a href={verifyUrl} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-[10px] text-primary underline underline-offset-2 break-all">
                sgvnigeria.com/verify-receipt
              </a>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2 print:hidden sm:grid-cols-[1fr_auto_1fr] sm:gap-3">
            <Button
              variant="outline"
              className="w-full gap-2 border-border/50"
              onClick={() => onOpenChange(false)}
              disabled={isDownloading}
            >
              <X className="h-4 w-4" />
              Close
            </Button>
            <Button
              variant="outline"
              className="w-full gap-2 border-primary/30 text-primary hover:bg-primary/10"
              onClick={handlePrint}
              disabled={isDownloading}
            >
              <Printer className="h-4 w-4" />
              <span>Print</span>
            </Button>
            <Button
              className="w-full gap-2 bg-primary text-primary-foreground hover:bg-primary/90"
              onClick={handleDownloadPDF}
              disabled={isDownloading}
            >
              {isDownloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              <span>{isDownloading ? 'Downloading…' : 'Fast Download PDF'}</span>
            </Button>
          </div>

          <div className="flex items-center justify-center gap-2">
            <img src={sgvLogo} alt="SGV" className="h-6 w-auto rounded" />
            <p className="text-xs text-muted-foreground">
              Powered by Strathmore Global Ventures Payment System
            </p>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default PaymentReceipt;
