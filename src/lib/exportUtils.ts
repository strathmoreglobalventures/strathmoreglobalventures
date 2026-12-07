import { escapeHtml } from '@/lib/escapeHtml';
import { format } from 'date-fns';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { toast } from 'sonner';

const PROCESSING_FEE = 200;

interface PaymentForCSV {
  id: string;
  amount: number;
  status: string;
  created_at: string;
  paid_at: string | null;
  paystack_reference: string | null;
  refunded_at?: string | null;
}

interface CustomerForCSV {
  full_name?: string;
  unique_id?: number;
  email?: string | null;
}

export const exportPaymentsToCSV = (
  payments: PaymentForCSV[],
  customers?: Map<string, CustomerForCSV>,
  filename?: string
) => {
  const headers = customers
    ? ['Date', 'Customer ID', 'Customer Name', 'Email', 'Amount (₦)', 'Status', 'Reference', 'Paid At']
    : ['Date', 'Amount (₦)', 'Status', 'Reference', 'Paid At'];

  const rows = payments.map(p => {
    const customer = customers?.get((p as any).customer_id);
    const base = [
      format(new Date(p.created_at), 'yyyy-MM-dd HH:mm:ss'),
      ...(customers ? [
        customer?.unique_id?.toString().padStart(5, '0') || '',
        customer?.full_name || 'Unknown',
        customer?.email || '',
      ] : []),
      p.amount.toLocaleString(),
      p.status,
      p.paystack_reference || '',
      p.paid_at ? format(new Date(p.paid_at), 'yyyy-MM-dd HH:mm:ss') : '',
    ];
    return base.map(v => `"${v}"`).join(',');
  });

  const csv = [headers.join(','), ...rows].join('\n');
  downloadCSV(csv, filename || `payments_${format(new Date(), 'yyyy-MM-dd')}.csv`);
};

export const exportBillsToCSV = (
  bills: Array<{
    billing_month: string;
    amount: number;
    paid_amount: number;
    status: string;
    due_date: string;
    is_pre_digital?: boolean;
  }>,
  customerName?: string,
  filename?: string
) => {
  const headers = ['Billing Month', 'Amount (₦)', 'Paid (₦)', 'Balance (₦)', 'Status', 'Due Date', 'Type'];
  const rows = bills.map(b => [
    format(new Date(b.billing_month), 'MMMM yyyy'),
    b.amount.toLocaleString(),
    b.paid_amount.toLocaleString(),
    (b.amount - b.paid_amount).toLocaleString(),
    b.status,
    format(new Date(b.due_date), 'yyyy-MM-dd'),
    b.is_pre_digital ? 'Pre-Digital' : 'Digital',
  ].map(v => `"${v}"`).join(','));

  const csv = [headers.join(','), ...rows].join('\n');
  const name = customerName ? `bills_${customerName.replace(/\s+/g, '_')}_${format(new Date(), 'yyyy-MM-dd')}.csv` : filename || `bills_${format(new Date(), 'yyyy-MM-dd')}.csv`;
  downloadCSV(csv, name);
};

export const generateAccountStatement = async (
  customerName: string,
  customerId: number,
  address: string,
  bills: Array<{
    billing_month: string;
    amount: number;
    paid_amount: number;
    status: string;
    due_date: string;
    is_pre_digital?: boolean;
  }>,
  payments: Array<{
    amount: number;
    status: string;
    created_at: string;
    paid_at: string | null;
    paystack_reference: string | null;
  }>,
  propertyType?: string,
  creditBalance?: number
) => {
  const now = new Date();
  const paidPayments = payments.filter(p => p.status === 'paid');
  const sortedBills = [...bills].sort((a, b) => new Date(a.billing_month).getTime() - new Date(b.billing_month).getTime());

  // Build unified transaction ledger sorted by date
  type LedgerEntry = {
    date: Date;
    type: 'bill' | 'payment';
    ref: string;
    description: string;
    debit: number;
    credit: number;
    totalPaid?: number;
    processingFee?: number;
    creditedAmount?: number;
    channel?: string;
  };

  const ledger: LedgerEntry[] = [];

  for (const bill of sortedBills) {
    ledger.push({
      date: new Date(bill.billing_month),
      type: 'bill',
      ref: `BILL-${format(new Date(bill.billing_month), 'yyyyMM')}`,
      description: `Monthly Waste Disposal Charge — ${format(new Date(bill.billing_month), 'MMMM yyyy')}${bill.is_pre_digital ? ' (Pre-Digital)' : ''}`,
      debit: bill.amount,
      credit: 0,
    });
  }

  for (const p of paidPayments) {
    const payDate = new Date(p.paid_at || p.created_at);
    const ref = p.paystack_reference || `PAY-${format(payDate, 'yyyyMMddHHmm')}`;
    const isDva = ref.toLowerCase().includes('dva') || ref.toLowerCase().includes('trfr') || ref.toLowerCase().includes('ded');
    const channel = isDva ? 'Virtual Account' : 'Online Payment';
    
    // p.amount is the credited amount (after fee deduction)
    const creditedAmount = p.amount;
    const totalPaid = creditedAmount + PROCESSING_FEE;

    ledger.push({
      date: payDate,
      type: 'payment',
      ref,
      description: isDva ? 'Virtual Account Payment' : 'Online Payment',
      debit: 0,
      credit: creditedAmount,
      totalPaid,
      processingFee: PROCESSING_FEE,
      creditedAmount,
      channel,
    });
  }

  ledger.sort((a, b) => a.date.getTime() - b.date.getTime());

  // Calculate summary
  const totalBillsIssued = sortedBills.reduce((s, b) => s + b.amount, 0);
  const totalPaymentsCredited = ledger.filter(e => e.type === 'payment').reduce((s, e) => s + e.credit, 0);
  const totalAmountsPaid = ledger.filter(e => e.type === 'payment').reduce((s, e) => s + (e.totalPaid || 0), 0);
  const totalProcessingFees = paidPayments.length * PROCESSING_FEE;
  const openingBalance = 0;
  const effectiveCreditBalance = Math.max(0, creditBalance || 0);
  const currentOutstanding = sortedBills.reduce((sum, bill) => sum + Math.max(0, bill.amount - bill.paid_amount), 0);

  // Closing balance must reflect the same source of truth used on the dashboard:
  // current unpaid bills minus current stored credit balance.
  const closingBalance = currentOutstanding - effectiveCreditBalance;

  // Statement period
  const periodStart = ledger.length > 0 ? format(ledger[0].date, 'dd MMM yyyy') : 'N/A';
  const periodEnd = format(now, 'dd MMM yyyy');

  const balanceSuffix = (val: number) => val > 0 ? 'DR' : val < 0 ? 'CR' : '';
  const absFormat = (val: number) => `₦${Math.abs(val).toLocaleString()}`;

  // Build ledger rows with running balance
  let runningBalance = openingBalance;
  const ledgerRows = ledger.map(entry => {
    runningBalance += entry.debit - entry.credit;
    const balSuffix = balanceSuffix(runningBalance);
    const mainRow = `
      <tr>
        <td style="white-space:nowrap;">${format(entry.date, 'dd MMM yyyy')}</td>
        <td style="font-family:monospace;color:#6b7280;font-size:11px;">${escapeHtml(entry.ref)}</td>
        <td>${escapeHtml(entry.description)}</td>
        <td style="text-align:right;color:#dc2626;font-weight:${entry.debit > 0 ? '600' : '400'};">${entry.debit > 0 ? `₦${entry.debit.toLocaleString()}` : ''}</td>
        <td style="text-align:right;color:#16a34a;font-weight:${entry.credit > 0 ? '600' : '400'};">${entry.credit > 0 ? `₦${entry.credit.toLocaleString()}` : ''}</td>
        <td style="text-align:right;font-weight:700;color:${runningBalance > 0 ? '#dc2626' : '#16a34a'};">${absFormat(runningBalance)} ${balSuffix}</td>
      </tr>`;

    const subRow = entry.type === 'payment' ? `
      <tr class="sub-row">
        <td colspan="6">
          └─ Total Paid: <strong style="color:#1f2937">₦${(entry.totalPaid || 0).toLocaleString()}</strong> &nbsp;|&nbsp; Processing Fee: <strong style="color:#92400e">₦${PROCESSING_FEE.toLocaleString()}</strong> &nbsp;|&nbsp; Credited: <strong style="color:#16a34a">₦${(entry.creditedAmount || 0).toLocaleString()}</strong> &nbsp;|&nbsp; Channel: <strong style="color:#166534">${escapeHtml(entry.channel)}</strong>
        </td>
      </tr>` : '';

    return mainRow + subRow;
  }).join('');

  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Account Statement — ${escapeHtml(customerName)}</title>
    <style>
      @media print { body { margin: 0; padding: 16px; } @page { size: A4; margin: 10mm 12mm; } .no-print { display: none !important; } }
      * { box-sizing: border-box; margin: 0; padding: 0; }
      body { font-family: 'Segoe UI', -apple-system, sans-serif; padding: 24px; color: #1f2937; background: #fff; font-size: 12px; line-height: 1.5; -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale; text-rendering: optimizeLegibility; }
      table { width: 100%; border-collapse: collapse; }
      th { background: #166534; color: #fff; padding: 10px 8px; text-align: left; font-size: 10px; text-transform: uppercase; letter-spacing: 0.8px; font-weight: 600; }
      th:nth-child(4), th:nth-child(5), th:nth-child(6) { text-align: right; }
      td { padding: 7px 8px; border-bottom: 1px solid #e5e7eb; font-size: 12px; }
      tr:nth-child(even):not(.sub-row) { background: #f9fafb; }
      .sub-row td { background: #f0fdf4; font-size: 11px; color: #6b7280; padding: 4px 8px 8px 28px; }

      .header-bar {
        background: linear-gradient(135deg, #14532d 0%, #166534 40%, #15803d 100%);
        color: #fff; padding: 28px 24px; border-radius: 10px; margin-bottom: 20px;
        position: relative; overflow: hidden;
      }
      .header-bar::after {
        content: ''; position: absolute; top: -30%; right: -5%; width: 200px; height: 200px;
        background: radial-gradient(circle, rgba(255,255,255,0.08) 0%, transparent 70%);
        border-radius: 50%;
      }
      .header-bar h2 { font-size: 13px; opacity: 0.85; font-weight: 400; letter-spacing: 1.5px; text-transform: uppercase; }
      .header-bar h1 { font-size: 26px; font-weight: 800; letter-spacing: 0.5px; margin-top: 4px; }
      .header-meta { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 18px; font-size: 12px; }
      .header-meta p { margin: 0; }
      .header-meta .label { opacity: 0.7; font-size: 11px; }
      .header-meta .value { font-weight: 600; font-size: 14px; margin-top: 2px; }

      .summary-box { background: #fff; border: 2px solid #16a34a; border-radius: 10px; padding: 20px; margin-bottom: 20px; }
      .summary-box h3 { font-size: 12px; text-transform: uppercase; letter-spacing: 0.8px; color: #166534; font-weight: 700; margin-bottom: 14px; border-bottom: 2px solid #dcfce7; padding-bottom: 8px; }
      .summary-row { display: flex; justify-content: space-between; padding: 7px 0; font-size: 13px; border-bottom: 1px solid #f3f4f6; }
      .summary-row:last-child { border-bottom: none; }
      .summary-row.total { background: linear-gradient(90deg, #f0fdf4, #dcfce7); margin: 8px -12px 0; padding: 12px; border-radius: 6px; font-weight: 800; font-size: 15px; }
      .summary-label { color: #6b7280; }

      .section-title { font-size: 12px; text-transform: uppercase; letter-spacing: 0.8px; color: #166534; font-weight: 700; margin: 0 0 10px; padding-bottom: 6px; border-bottom: 2px solid #dcfce7; }

      .footer { margin-top: 24px; padding-top: 16px; border-top: 3px solid #166534; }
      .footer-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 14px; font-size: 11px; color: #6b7280; }
      .footer-grid h4 { color: #166534; font-size: 11px; font-weight: 700; margin-bottom: 4px; text-transform: uppercase; letter-spacing: 0.5px; }
      .fee-notice { background: linear-gradient(90deg, #fefce8, #fffbeb); border: 1px solid #fde68a; border-radius: 8px; padding: 12px 14px; margin-bottom: 14px; font-size: 11px; color: #92400e; }
      .watermark { text-align: center; font-style: italic; color: #9ca3af; margin-top: 8px; font-size: 11px; }
      .brand-footer { text-align: center; color: #6b7280; font-size: 11px; margin-top: 4px; padding-top: 8px; border-top: 1px solid #e5e7eb; }

      .btn-print { display: inline-flex; align-items: center; gap: 8px; background: linear-gradient(135deg, #166534, #16a34a); color: #fff; border: none; padding: 12px 24px; border-radius: 8px; cursor: pointer; font-size: 13px; font-weight: 600; margin-bottom: 20px; box-shadow: 0 4px 12px rgba(22,163,74,0.3); }
      .btn-print:hover { background: linear-gradient(135deg, #14532d, #15803d); }
    </style></head>
    <body>
      <button class="btn-print no-print" onclick="window.print()">🖨️ Print / Save as PDF</button>

      <div class="header-bar">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:12px;position:relative;z-index:1;">
          <div>
            <h2>Strathmore Global Ventures</h2>
            <h1>ACCOUNT STATEMENT</h1>
          </div>
          <div style="text-align:right;font-size:12px;opacity:0.9;">
            <p>Generated: ${format(now, 'dd MMMM yyyy, h:mm a')}</p>
            <p style="margin-top:4px;">Period: ${periodStart} — ${periodEnd}</p>
          </div>
        </div>
        <div class="header-meta">
          <div>
            <p class="label">Customer Name</p>
            <p class="value">${escapeHtml(customerName)}</p>
          </div>
          <div>
            <p class="label">Account Number</p>
            <p class="value" style="font-family:monospace;">${customerId.toString().padStart(5, '0')}</p>
          </div>
          <div>
            <p class="label">Property Address</p>
            <p class="value" style="font-size:12px;">${escapeHtml(address)}</p>
          </div>
          <div>
            <p class="label">Property Type</p>
            <p class="value" style="text-transform:capitalize;">${escapeHtml(propertyType || 'N/A')}</p>
          </div>
        </div>
      </div>

      <div class="summary-box">
        <h3>Account Summary</h3>
        <div class="summary-row">
          <span class="summary-label">Opening Balance:</span>
          <span>₦0.00</span>
        </div>
        <div class="summary-row">
          <span class="summary-label">Total Bills Issued:</span>
          <span style="color:#dc2626;font-weight:600;">₦${totalBillsIssued.toLocaleString()}</span>
        </div>
        <div class="summary-row">
          <span class="summary-label">Total Amounts Paid (incl. fees):</span>
          <span style="color:#1f2937;font-weight:700;">₦${totalAmountsPaid.toLocaleString()}</span>
        </div>
        <div class="summary-row">
          <span class="summary-label">Total Processing Fees (₦${PROCESSING_FEE} × ${paidPayments.length}):</span>
          <span style="color:#92400e;font-weight:600;">₦${totalProcessingFees.toLocaleString()}</span>
        </div>
        <div class="summary-row">
          <span class="summary-label">Total Credited to Account:</span>
          <span style="color:#16a34a;font-weight:600;">₦${totalPaymentsCredited.toLocaleString()}</span>
        </div>
        <div class="summary-row">
          <span class="summary-label">Current Outstanding Bills:</span>
          <span style="color:#dc2626;font-weight:600;">₦${currentOutstanding.toLocaleString()}</span>
        </div>
        ${effectiveCreditBalance > 0 ? `<div class="summary-row">
          <span class="summary-label">Credit Balance (Dashboard):</span>
          <span style="color:#16a34a;font-weight:700;">₦${effectiveCreditBalance.toLocaleString()}</span>
        </div>` : ''}
        <div class="summary-row total">
          <span style="color:#166534;">Closing Balance:</span>
          <span style="color:${closingBalance > 0 ? '#dc2626' : '#16a34a'};">${absFormat(closingBalance)} ${balanceSuffix(closingBalance)}</span>
        </div>
      </div>

      <h3 class="section-title">Transaction Details</h3>
      <div style="border-radius:8px;overflow:hidden;border:1px solid #e5e7eb;">
      <table>
        <thead>
          <tr>
            <th style="border-radius:0;">Date</th>
            <th>Ref</th>
            <th>Description</th>
            <th style="text-align:right;">Debit</th>
            <th style="text-align:right;">Credit</th>
            <th style="text-align:right;">Balance</th>
          </tr>
        </thead>
        <tbody>
          ${ledgerRows || '<tr><td colspan="6" style="padding:24px;text-align:center;color:#9ca3af;">No transactions found</td></tr>'}
        </tbody>
      </table>
      </div>

      <div class="footer">
        <div class="footer-grid">
          <div>
            <h4>Balance Legend</h4>
            <p><strong style="color:#16a34a;">CR</strong> = Funds available (credit balance)</p>
            <p><strong style="color:#dc2626;">DR</strong> = Amount owed (debit balance)</p>
          </div>
          <div>
            <h4>Disputes & Enquiries</h4>
            <p>Phone: 08060799568, 08023123672</p>
            <p>Website: sgvnigeria.com</p>
            <p>Mon – Fri: 8:00 AM – 5:00 PM</p>
          </div>
        </div>
        <div class="fee-notice">
          <strong>Processing Fee Notice:</strong> A ₦${PROCESSING_FEE} transaction processing fee is deducted from every payment regardless of channel. The "Total Paid" column shows the full amount you sent, while "Credit" shows the net amount applied to your account after the fee deduction.
        </div>
        <p class="watermark">This is a system-generated statement. No signature required.</p>
        <p class="brand-footer">© ${now.getFullYear()} Strathmore Global Ventures — Waste Disposal Services · Lagos, Nigeria</p>
      </div>
    </body></html>`;

  toast.loading('Generating account statement...', { id: 'statement-pdf' });

  try {
    await renderStatementPdf(html, customerName, customerId);
    toast.success('Statement downloaded successfully.', { id: 'statement-pdf', duration: 5000 });
  } catch (error) {
    console.error('High-resolution PDF generation failed, falling back to print window:', error);
    try {
      const printWindow = window.open('', '_blank', 'width=900,height=700');
      if (printWindow) {
        printWindow.document.write(html);
        printWindow.document.close();
        toast.success('Statement is ready in a new window.', { id: 'statement-pdf', duration: 5000 });
      } else {
        toast.error('Failed to generate statement. Please allow popups and try again.', { id: 'statement-pdf' });
      }
    } catch {
      toast.error('Failed to generate statement. Please try again.', { id: 'statement-pdf' });
    }
  }
};

async function renderStatementPdf(html: string, customerName: string, customerId: number) {
  const parser = new DOMParser();
  const parsed = parser.parseFromString(html, 'text/html');
  const styleContent = parsed.querySelector('style')?.textContent ?? '';
  const bodyContent = parsed.body.innerHTML;

  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-10000px';
  host.style.top = '0';
  host.style.width = '794px';
  host.style.background = '#ffffff';
  host.style.zIndex = '-1';
  host.innerHTML = `<style>${styleContent}</style><div id="statement-pdf-root">${bodyContent}</div>`;

  document.body.appendChild(host);

  try {
    const statementRoot = host.querySelector('#statement-pdf-root') as HTMLElement | null;
    if (!statementRoot) throw new Error('Statement root not found');

    statementRoot.querySelectorAll('.no-print').forEach((node) => node.remove());

    // Use moderate scale to prevent hanging on large statements
    const renderScale = Math.min(3, Math.max(2, Math.ceil(window.devicePixelRatio)));

    // Add timeout protection
    const canvasPromise = html2canvas(statementRoot, {
      scale: renderScale,
      useCORS: true,
      logging: false,
      backgroundColor: '#ffffff',
      windowWidth: statementRoot.scrollWidth,
      windowHeight: statementRoot.scrollHeight,
    });

    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('PDF generation timed out')), 30000)
    );

    const canvas = await Promise.race([canvasPromise, timeoutPromise]);

    const imageData = canvas.toDataURL('image/png', 1.0);
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4', compress: true });

    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const imageWidth = pageWidth;
    const imageHeight = (canvas.height * imageWidth) / canvas.width;

    let remainingHeight = imageHeight;
    let yOffset = 0;

    pdf.addImage(imageData, 'PNG', 0, yOffset, imageWidth, imageHeight, undefined, 'FAST');
    remainingHeight -= pageHeight;

    while (remainingHeight > 0) {
      yOffset = remainingHeight - imageHeight;
      pdf.addPage();
      pdf.addImage(imageData, 'PNG', 0, yOffset, imageWidth, imageHeight, undefined, 'FAST');
      remainingHeight -= pageHeight;
    }

    const safeName = customerName.replace(/\s+/g, '_');
    const filename = `account_statement_${customerId.toString().padStart(5, '0')}_${safeName}_${format(new Date(), 'yyyy-MM-dd')}.pdf`;
    pdf.save(filename);
  } finally {
    if (host.parentNode) {
      host.parentNode.removeChild(host);
    }
  }
}

function downloadCSV(csv: string, filename: string) {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  URL.revokeObjectURL(link.href);
}