import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { Plus, User, Trash2, Loader2, Copy, Phone, Mail, Pencil, CreditCard, Building, Briefcase, UserPlus, RefreshCw, Filter, History, RotateCcw, FileDown, Send, MessageCircle, CheckSquare, Square, FileText, Tag, CheckCircle, ChevronDown, Megaphone, QrCode, AlertCircle, Clock } from 'lucide-react';
import { Textarea } from '@/components/ui/textarea';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from '@/components/ui/dropdown-menu';
import { generatePaymentInstructions } from '@/components/PaymentInstructionsPDF';
import PreOnboardingPayments from './PreOnboardingPayments';
import { logAdminAction } from '@/lib/adminLogger';
import CustomerQRCode from './CustomerQRCode';
import AnnouncementsManager, { type Announcement } from './AnnouncementsManager';
import DevTestReceiptCard from './DevTestReceiptCard';
import JanuaryBillGenerator from './JanuaryBillGenerator';
import CustomerPaymentHistory from './CustomerPaymentHistory';

import { DEV_TEST_CUSTOMER_UNIQUE_ID } from '@/lib/devTestAccount';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Checkbox } from '@/components/ui/checkbox';
import { HousingNumber } from './HousingManager';
import PasswordConfirmDialog from '@/components/PasswordConfirmDialog';

const QrStatusToggles = ({ customer, onUpdated }: { customer: Customer; onUpdated: () => void }) => {
  const [printed, setPrinted] = useState(!!customer.qr_printed);
  const [pasted, setPasted] = useState(!!customer.qr_pasted);
  const [saving, setSaving] = useState<'printed' | 'pasted' | null>(null);

  useEffect(() => {
    setPrinted(!!customer.qr_printed);
    setPasted(!!customer.qr_pasted);
  }, [customer.qr_printed, customer.qr_pasted]);

  const update = async (field: 'qr_printed' | 'qr_pasted', value: boolean) => {
    const key = field === 'qr_printed' ? 'printed' : 'pasted';
    setSaving(key);
    if (field === 'qr_printed') setPrinted(value); else setPasted(value);
    const { error } = await supabase
      .from('customers')
      .update({ [field]: value } as any)
      .eq('id', customer.id);
    if (error) {
      toast.error('Failed to save');
      if (field === 'qr_printed') setPrinted(!value); else setPasted(!value);
    } else {
      toast.success(`QR ${key} ${value ? 'marked' : 'unmarked'}`);
      onUpdated();
    }
    setSaving(null);
  };

  return (
    <div className="flex flex-wrap items-center gap-3 pt-1 border-t border-primary/10">
      <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
        <Checkbox
          checked={printed}
          disabled={saving === 'printed'}
          onCheckedChange={(c) => update('qr_printed', !!c)}
        />
        <span className="font-medium">Printed</span>
      </label>
      <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
        <Checkbox
          checked={pasted}
          disabled={saving === 'pasted'}
          onCheckedChange={(c) => update('qr_pasted', !!c)}
        />
        <span className="font-medium">Pasted on bin</span>
      </label>
    </div>
  );
};

export interface Customer {
  id: string;
  unique_id: number;
  full_name: string;
  email: string | null;
  whatsapp_number: string | null;
  mobile_number: string | null;
  housing_number_id: string;
  user_id: string | null;
  paystack_customer_code: string | null;
  paystack_dva_account_number: string | null;
  paystack_dva_bank_name: string | null;
  paystack_dva_account_name: string | null;
  created_at: string;
  title: string | null;
  business_name: string | null;
  contact_person_first_name: string | null;
  contact_person_last_name: string | null;
  contact_person_email: string | null;
  contact_person_mobile: string | null;
  contact_person_whatsapp: string | null;
  contact_person_position: string | null;
  property_spaces: { category: string; property_type: string; units_occupied: number; custom_price?: number | null }[];
  pre_onboarding_paid_months?: string[];
  qr_printed?: boolean;
  qr_pasted?: boolean;
}

interface CustomerManagerProps {
  customers: Customer[];
  selectedHousing: HousingNumber | null;
  selectedStreetName?: string | null;
  selectedEstateName?: string | null;
  onCustomerAdded: () => void;
  onCustomerDeleted: () => void;
}

const TITLE_OPTIONS = ['Mr', 'Mrs', 'Miss', 'Ms', 'Dr', 'Prof', 'Col', 'Pastor', 'Rev', 'Hon', 'Bishop', 'Chief', 'Engr', 'Barr', 'Others'];

const CustomerManager = ({
  customers,
  selectedHousing,
  selectedStreetName,
  selectedEstateName,
  onCustomerAdded,
  onCustomerDeleted,
}: CustomerManagerProps) => {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  // Residential fields
  const [title, setTitle] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  
  // Commercial/Institution fields
  const [businessName, setBusinessName] = useState('');
  const [contactFirstName, setContactFirstName] = useState('');
  const [contactLastName, setContactLastName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactMobile, setContactMobile] = useState('');
  const [contactWhatsapp, setContactWhatsapp] = useState('');
  const [contactPosition, setContactPosition] = useState('');
  // Property spaces
  const [propertySpaces, setPropertySpaces] = useState<{ category: string; property_type: string; units_occupied: number; custom_price?: number | null }[]>([]);

  const [loading, setLoading] = useState(false);
  const [dvaLoading, setDvaLoading] = useState(false);
  const [paystackUpdateLoading, setPaystackUpdateLoading] = useState(false);
  const [updatingDvaCustomerId, setUpdatingDvaCustomerId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Customer | null>(null);
  const [editTarget, setEditTarget] = useState<Customer | null>(null);
  const [newCustomerId, setNewCustomerId] = useState<number | null>(null);
  const [newCustomerData, setNewCustomerData] = useState<Customer | null>(null);
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);
  const [editConfirmOpen, setEditConfirmOpen] = useState(false);
  const [editChanges, setEditChanges] = useState<{ field: string; oldVal: string; newVal: string }[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [regeneratingDvaCustomerId, setRegeneratingDvaCustomerId] = useState<string | null>(null);
  const [dvaHistoryOpen, setDvaHistoryOpen] = useState(false);
  const [dvaHistoryCustomer, setDvaHistoryCustomer] = useState<Customer | null>(null);
  const [dvaHistory, setDvaHistory] = useState<{ id: string; account_number: string; bank_name: string; account_name: string; deactivated_at: string; deactivation_reason: string }[]>([]);
  const [dvaHistoryLoading, setDvaHistoryLoading] = useState(false);
  const [regenerateConfirmOpen, setRegenerateConfirmOpen] = useState(false);
  const [regenerateTarget, setRegenerateTarget] = useState<Customer | null>(null);
  const [sendingDetailsCustomerId, setSendingDetailsCustomerId] = useState<string | null>(null);
  const [selectedCustomers, setSelectedCustomers] = useState<Set<string>>(new Set());
  const [bulkSendingEmail, setBulkSendingEmail] = useState(false);
  const [bulkSendingWhatsApp, setBulkSendingWhatsApp] = useState(false);
  const [sendingBillNotifyId, setSendingBillNotifyId] = useState<string | null>(null);
  const [whatsappSentCustomers, setWhatsappSentCustomers] = useState<Set<string>>(new Set());
  const [unpaidBillsMap, setUnpaidBillsMap] = useState<Record<string, number>>({});
  const [lastReminderMap, setLastReminderMap] = useState<Record<string, string>>({});
  const [sendingReminderId, setSendingReminderId] = useState<string | null>(null);
  
  // Announcements (broadcast messages admins can save and send via WhatsApp)
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [announcementsDialogOpen, setAnnouncementsDialogOpen] = useState(false);

  // Load announcements once on mount
  useEffect(() => {
    const loadAnnouncements = async () => {
      const { data } = await (supabase as any)
        .from('announcements')
        .select('id, title, message_body')
        .order('created_at', { ascending: false });
      if (data) setAnnouncements(data as Announcement[]);
    };
    loadAnnouncements();
  }, []);

  // Load WhatsApp bill notification status, unpaid bills, and last reminder for customers
  useEffect(() => {
    const currentMonth = new Date().toISOString().slice(0, 7);
    const customerIds = customers.map(c => c.id);
    if (customerIds.length === 0) return;

    const loadWhatsappStatus = async () => {
      const { data } = await supabase
        .from('notification_logs')
        .select('customer_id')
        .eq('channel', 'whatsapp_bill_statement')
        .eq('status', 'sent')
        .gte('created_at', `${currentMonth}-01T00:00:00Z`)
        .in('customer_id', customerIds);
      if (data && data.length > 0) {
        setWhatsappSentCustomers(new Set(data.map(d => d.customer_id)));
      }
    };

        const loadUnpaidBills = async () => {
      let allBills: { customer_id: string; amount: number; paid_amount: number | null }[] = [];
      let from = 0;
      const pageSize = 1000;

      while (true) {
        const { data, error } = await supabase
          .from('customer_bills')
          .select('customer_id, amount, paid_amount, status')
          .in('customer_id', customerIds)
          .neq('status', 'paid')
          .range(from, from + pageSize - 1);

        if (error || !data || data.length === 0) break;
        allBills = allBills.concat(data);
        if (data.length < pageSize) break;
        from += pageSize;
      }

      const map: Record<string, number> = {};
      allBills.forEach((b) => {
        map[b.customer_id] = (map[b.customer_id] || 0) + (Number(b.amount) - Number(b.paid_amount || 0));
      });
      setUnpaidBillsMap(map);
    };

    const loadLastReminders = async () => {
      const { data } = await supabase
        .from('notification_logs')
        .select('customer_id, sent_at')
        .eq('channel', 'whatsapp_payment_reminder')
        .eq('status', 'sent')
        .in('customer_id', customerIds)
        .order('sent_at', { ascending: false });
      if (data) {
        const map: Record<string, string> = {};
        data.forEach(d => {
          if (!map[d.customer_id] && d.sent_at) map[d.customer_id] = d.sent_at;
        });
        setLastReminderMap(map);
      }
    };

    loadWhatsappStatus();
    loadUnpaidBills();
    loadLastReminders();
  }, [customers]);

  const sendPaymentDetailsViaEmail = async (customer: Customer) => {
    if (!customer.email) {
      toast.error('Customer has no email address');
      return;
    }
    if (!customer.paystack_dva_account_number) {
      toast.error('Customer has no virtual account');
      return;
    }
    setSendingDetailsCustomerId(customer.id);
    try {
      const { data, error } = await supabase.functions.invoke('send-payment-details', {
        body: { customerId: customer.id },
      });
      if (error || !data?.success) {
        throw new Error(data?.error || error?.message || 'Failed to send');
      }
      toast.success(`Payment details sent to ${customer.email}`);
    } catch (err: any) {
      toast.error(err.message || 'Failed to send payment details');
    } finally {
      setSendingDetailsCustomerId(null);
    }
  };

  const sendPaymentDetailsViaWhatsApp = (customer: Customer) => {
    const phone = customer.whatsapp_number || customer.mobile_number;
    if (!phone) {
      toast.error('Customer has no WhatsApp/mobile number');
      return;
    }
    if (!customer.paystack_dva_account_number) {
      toast.error('Customer has no virtual account');
      return;
    }
    const cleanPhone = phone.replace(/[^0-9]/g, '');
    const baseName = (customer.paystack_dva_account_name || customer.full_name || '').toUpperCase();
    const dvaDisplayName = baseName.startsWith('STRATHMOREGLO/')
      ? baseName
      : `STRATHMOREGLO/${baseName.replace(/^STRATHMOREGLO\/?/i, '').trim()}`;
    const message = `Hello ${customer.full_name},\n\nHere are your payment details for waste management services:\n\n🏦 *Virtual Account Details*\n• Account Name: ${dvaDisplayName}\n• Account Number: ${customer.paystack_dva_account_number}\n• Bank: ${customer.paystack_dva_bank_name}\n\nCustomer ID: ${customer.unique_id}\n\nTransfer directly to this account to settle your bills. Payments are automatically recorded.\n\n— SGV Waste Management`;
    const url = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
    window.open(url, '_blank');
  };

  const sendBillStatementViaWhatsApp = async (customer: Customer) => {
    const phone = customer.whatsapp_number || customer.mobile_number;
    if (!phone) {
      toast.error('Customer has no WhatsApp/mobile number');
      return;
    }
    // Format phone: strip non-digits, ensure starts with 234
    let cleanPhone = phone.replace(/[^0-9]/g, '');
    if (cleanPhone.startsWith('0')) {
      cleanPhone = '234' + cleanPhone.slice(1);
    } else if (!cleanPhone.startsWith('234')) {
      cleanPhone = '234' + cleanPhone;
    }

    // Fetch bills + address (full house address) in parallel
    const [{ data: bills }, { data: addressRow }] = await Promise.all([
      supabase
        .from('customer_bills')
        .select('*')
        .eq('customer_id', customer.id)
        .order('billing_month', { ascending: false }),
      supabase
        .from('housing_numbers')
        .select('number, streets!inner(name, estates!inner(name))')
        .eq('id', customer.housing_number_id)
        .maybeSingle(),
    ]);

    const housing: any = addressRow;
    const streetObj: any = housing?.streets;
    const estateObj: any = streetObj?.estates;
    const customerAddress = housing
      ? `No ${housing.number}${streetObj?.name ? `, ${streetObj.name} street` : ''}${estateObj?.name ? `, ${estateObj.name} estate` : ''}`
      : '';

    const unpaidBills = (bills || []).filter(b => b.status !== 'paid');
    const currentBill = unpaidBills[0];
    const totalOutstanding = unpaidBills.reduce((sum, b) => sum + (b.amount - b.paid_amount), 0);
    const currentMonth = new Date().toISOString().slice(0, 7);
    const arrearsBills = unpaidBills.filter(b => b.billing_month < `${currentMonth}-01`);
    const totalArrears = arrearsBills.reduce((sum, b) => sum + (b.amount - b.paid_amount), 0);

    const formatMonth = (d: string) => new Date(d).toLocaleDateString('en-NG', { year: 'numeric', month: 'long' });
    const formatDate = (d: string) => new Date(d).toLocaleDateString('en-NG', { year: 'numeric', month: 'long', day: 'numeric' });

    const PROCESSING_FEE = 200;
    const addressLine = customerAddress ? `\nAddress: *${customerAddress}*` : '';
    let message = `*Waste Disposal Bill Invoice*\n_Lagos Waste Management Authority_\n\nDear *${customer.full_name}*,\nCustomer ID: *${customer.unique_id.toString().padStart(5, '0')}*${addressLine}\n`;


    if (currentBill) {
      message += `\n*Bill for ${formatMonth(currentBill.billing_month)}*\n`;
    }

    const totalWithFee = totalOutstanding + PROCESSING_FEE;
    message += `\n*Total Amount Due: ₦${totalWithFee.toLocaleString()}*\n_(Includes ₦${PROCESSING_FEE.toLocaleString()} transaction processing fee)_\n`;

    if (arrearsBills.length > 0) {
      message += `\n${arrearsBills.length} overdue bill(s):\n`;
      arrearsBills.forEach(b => {
        message += `• ${formatMonth(b.billing_month)}: ₦${(b.amount - b.paid_amount).toLocaleString()}\n`;
      });
    }

    if (customer.paystack_dva_account_number) {
      const baseN = (customer.paystack_dva_account_name || customer.full_name || '').toUpperCase();
      const dvaN = baseN.startsWith('STRATHMOREGLO/') ? baseN : `STRATHMOREGLO/${baseN.replace(/^STRATHMOREGLO\/?/i, '').trim()}`;
      message += `\n*Pay via Dedicated Account*\nBank: ${customer.paystack_dva_bank_name}\nAccount No: ${customer.paystack_dva_account_number}\nAccount Name: ${dvaN}\n_Transfers are automatically recorded._\n`;
    }

    message += `\n*Pay Online*\nVisit sgvnigeria.com to pay securely, view payment history & download receipts.\n`;
    message += `\nA ₦${PROCESSING_FEE.toLocaleString()} transaction processing fee applies to all payments.\n`;
    message += `\n*Please pay as soon as possible to avoid service disruption.*\n`;
    message += `\nQuestions? Call:\n08060799568\n08023123672\n\n— _Strathmore Global Ventures_`;

    const url = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
    window.open(url, '_blank');

    // Log the WhatsApp send to notification_logs
    await supabase.from('notification_logs').insert({
      customer_id: customer.id,
      channel: 'whatsapp_bill_statement',
      status: 'sent',
      sent_at: new Date().toISOString(),
      message_content: `Bill statement sent via WhatsApp for ${new Date().toISOString().slice(0, 7)}`,
    });
    setWhatsappSentCustomers(prev => new Set(prev).add(customer.id));
  };

  const sendPaymentReminderViaWhatsApp = async (customer: Customer) => {
    const phone = customer.whatsapp_number || customer.mobile_number;
    if (!phone) {
      toast.error('Customer has no WhatsApp/mobile number');
      return;
    }
    let cleanPhone = phone.replace(/[^0-9]/g, '');
    if (cleanPhone.startsWith('0')) cleanPhone = '234' + cleanPhone.slice(1);
    else if (!cleanPhone.startsWith('234')) cleanPhone = '234' + cleanPhone;

    const outstanding = unpaidBillsMap[customer.id] || 0;
    const PROCESSING_FEE = 200;
    const total = outstanding + PROCESSING_FEE;

    let message = `Dear *${customer.full_name}*,\n\nThis is a friendly reminder that you have an outstanding balance of *₦${total.toLocaleString()}* _(includes ₦${PROCESSING_FEE} processing fee)_ for waste disposal services.\n`;

    if (customer.paystack_dva_account_number) {
      const baseN = (customer.paystack_dva_account_name || customer.full_name || '').toUpperCase();
      const dvaN = baseN.startsWith('STRATHMOREGLO/') ? baseN : `STRATHMOREGLO/${baseN.replace(/^STRATHMOREGLO\/?/i, '').trim()}`;
      message += `\n*Pay via Dedicated Account*\nBank: ${customer.paystack_dva_bank_name}\nAccount No: ${customer.paystack_dva_account_number}\nAccount Name: ${dvaN}\n`;
    }

    message += `\n*Pay Online*\nVisit sgvnigeria.com to pay securely.\n`;
    message += `\nPlease settle your outstanding balance to avoid service disruption.\n`;
    message += `\nQuestions? Call:\n08060799568\n08023123672\n\n— _Strathmore Global Ventures_`;

    setSendingReminderId(customer.id);
    const url = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
    window.open(url, '_blank');

    await supabase.from('notification_logs').insert({
      customer_id: customer.id,
      channel: 'whatsapp_payment_reminder',
      status: 'sent',
      sent_at: new Date().toISOString(),
      message_content: `Payment reminder sent via WhatsApp — ₦${total.toLocaleString()} outstanding`,
    });

    setLastReminderMap(prev => ({ ...prev, [customer.id]: new Date().toISOString() }));
    setSendingReminderId(null);
    toast.success(`Payment reminder sent to ${customer.full_name}`);
  };

  const sendAnnouncementViaWhatsApp = (customer: Customer, announcement: Announcement) => {
    const phone = customer.whatsapp_number || customer.mobile_number;
    if (!phone) {
      toast.error('Customer has no WhatsApp/mobile number');
      return;
    }
    let cleanPhone = phone.replace(/[^0-9]/g, '');
    if (cleanPhone.startsWith('0')) cleanPhone = '234' + cleanPhone.slice(1);
    else if (!cleanPhone.startsWith('234')) cleanPhone = '234' + cleanPhone;

    const message = announcement.message_body
      .replace(/\{customer_name\}/g, customer.full_name)
      .replace(/\{customer_id\}/g, customer.unique_id.toString().padStart(5, '0'));

    const url = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
    window.open(url, '_blank');
    toast.success(`WhatsApp opened for ${customer.full_name}`);
  };

  const handleBulkSendEmail = async () => {
    if (selectedCustomers.size === 0) return;
    setBulkSendingEmail(true);
    try {
      const { data, error } = await supabase.functions.invoke('send-bulk-payment-details', {
        body: { 
          customerIds: Array.from(selectedCustomers),
          method: 'email'
        },
      });
      if (error) throw error;
      const result = data as { success: boolean; results: { successful: number; failed: number; errors: string[] } };
      if (result.results.successful > 0) {
        toast.success(`Sent to ${result.results.successful} customer${result.results.successful > 1 ? 's' : ''}`);
      }
      if (result.results.failed > 0) {
        toast.error(`Failed: ${result.results.failed}`, { description: result.results.errors.slice(0, 3).join(', ') });
      }
      setSelectedCustomers(new Set());
    } catch (err: any) {
      toast.error(err.message || 'Failed to send bulk emails');
    } finally {
      setBulkSendingEmail(false);
    }
  };

  const handleBulkSendWhatsApp = async () => {
    if (selectedCustomers.size === 0) return;
    setBulkSendingWhatsApp(true);
    try {
      const { data, error } = await supabase.functions.invoke('send-bulk-payment-details', {
        body: { 
          customerIds: Array.from(selectedCustomers),
          method: 'whatsapp'
        },
      });
      if (error) throw error;
      const result = data as { success: boolean; results: { successful: number; failed: number; errors: string[] } };
      if (result.results.successful > 0) {
        toast.success(`Logged ${result.results.successful} WhatsApp notification${result.results.successful > 1 ? 's' : ''}`);
      }
      if (result.results.failed > 0) {
        toast.error(`Failed: ${result.results.failed}`, { description: result.results.errors.slice(0, 3).join(', ') });
      }
      setSelectedCustomers(new Set());
    } catch (err: any) {
      toast.error(err.message || 'Failed to process bulk WhatsApp');
    } finally {
      setBulkSendingWhatsApp(false);
    }
  };
  const sendBillNotification = async (customer: Customer) => {
    if (!customer.email) {
      toast.error('Customer has no email address');
      return;
    }
    setSendingBillNotifyId(customer.id);
    try {
      const { data, error } = await supabase.functions.invoke('send-bill-email', {
        body: {
          customerId: customer.id,
          includeArrears: true,
          paymentUrl: `${window.location.origin}/customer-bills?id=${customer.unique_id}`,
        },
      });
      if (error || !data?.success) {
        throw new Error(data?.error || error?.message || 'Failed to send');
      }
      toast.success(`Bill notification sent to ${customer.email}`);
    } catch (err: any) {
      toast.error(err.message || 'Failed to send bill notification');
    } finally {
      setSendingBillNotifyId(null);
    }
  };


  const toggleCustomerSelection = (customerId: string) => {
    setSelectedCustomers(prev => {
      const newSet = new Set(prev);
      if (newSet.has(customerId)) {
        newSet.delete(customerId);
      } else {
        newSet.add(customerId);
      }
      return newSet;
    });
  };

  const toggleSelectAll = () => {
    if (selectedCustomers.size === filteredCustomers.length) {
      setSelectedCustomers(new Set());
    } else {
      setSelectedCustomers(new Set(filteredCustomers.map(c => c.id)));
    }
  };

  const filteredCustomers = customers
    .filter((c) => c.housing_number_id === selectedHousing?.id)
    .filter((c) => {
      if (categoryFilter === 'all') return true;
      let spaces = c.property_spaces;
      if (typeof spaces === 'string') {
        try { spaces = JSON.parse(spaces as any); } catch { spaces = []; }
      }
      return Array.isArray(spaces) && spaces.some(s => s.category === categoryFilter);
    });

  // Determine if customer has commercial/institutional spaces based on property_spaces
  const hasCommercialOrInstitutionalSpaces = propertySpaces.some(
    s => s.category === 'Commercial' || s.category === 'Institutional'
  );

  const isCommercialOrInstitution = selectedHousing?.housing_type === 'commercial' || selectedHousing?.housing_type === 'institutional' || hasCommercialOrInstitutionalSpaces;

  const getDisplayName = () => {
    if (isCommercialOrInstitution) {
      return businessName.trim() || 'Business';
    }
    const t = title && title !== '' ? `${title} ` : '';
    return `${t}${fullName.trim()}`;
  };

  const handleAddCustomer = async () => {
    const displayName = getDisplayName();
    if (!displayName.trim() || !selectedHousing) {
      toast.error(isCommercialOrInstitution ? 'Please enter business/organization name' : 'Please enter customer name');
      return;
    }

    setLoading(true);
    try {
      const insertData: any = {
        full_name: displayName,
        email: isCommercialOrInstitution ? (contactEmail.trim() || email.trim() || null) : (email.trim() || null),
        whatsapp_number: isCommercialOrInstitution ? (contactWhatsapp.trim() || whatsappNumber.trim() || null) : (whatsappNumber.trim() || null),
        mobile_number: isCommercialOrInstitution ? (contactMobile.trim() || mobileNumber.trim() || null) : (mobileNumber.trim() || null),
        housing_number_id: selectedHousing.id,
        property_spaces: propertySpaces.length > 0 ? propertySpaces : [],
      };

      if (isCommercialOrInstitution) {
        insertData.business_name = businessName.trim() || null;
        insertData.contact_person_first_name = contactFirstName.trim() || null;
        insertData.contact_person_last_name = contactLastName.trim() || null;
        insertData.contact_person_email = contactEmail.trim() || null;
        insertData.contact_person_mobile = contactMobile.trim() || null;
        insertData.contact_person_whatsapp = contactWhatsapp.trim() || null;
        insertData.contact_person_position = contactPosition.trim() || null;
      } else {
        insertData.title = title || null;
      }

      const { data, error } = await supabase
        .from('customers')
        .insert(insertData)
        .select('*')
        .single();

      if (error) throw error;
      
      setNewCustomerId(data.unique_id);
      setNewCustomerData({ ...data, property_spaces: Array.isArray(data.property_spaces) ? data.property_spaces : [] } as unknown as Customer);
      toast.success(`Customer added with ID: ${data.unique_id}`);

      // Log admin action
      const hasCustomPrice = propertySpaces.some(s => s.custom_price != null && Number(s.custom_price) > 0);
      logAdminAction({
        actionType: 'create',
        entityType: 'customer',
        entityId: data.unique_id.toString(),
        details: {
          customer_name: displayName,
          housing_number_id: selectedHousing.id,
          property_spaces: propertySpaces.length,
          has_custom_pricing: hasCustomPrice,
          ...(hasCustomPrice ? {
            custom_priced_spaces: propertySpaces.filter(s => s.custom_price != null && Number(s.custom_price) > 0).map(s => ({
              category: s.category,
              property_type: s.property_type,
              custom_price: s.custom_price,
            })),
          } : {}),
        },
      });


      onCustomerAdded();

      // Automatically create Paystack DVA - edge function reads all data from DB
      setDvaLoading(true);
      try {
        const dvaResponse = await supabase.functions.invoke('create-paystack-dva', {
          body: { customerId: data.id },
        });

        if (dvaResponse.error) {
          console.error('DVA creation error:', dvaResponse.error);
          toast.error('Customer added but DVA creation failed. You can retry later.');
        } else if (dvaResponse.data?.dva) {
          setNewCustomerData(prev => prev ? {
            ...prev,
            paystack_dva_account_number: dvaResponse.data.dva.account_number,
            paystack_dva_bank_name: dvaResponse.data.dva.bank_name,
            paystack_dva_account_name: dvaResponse.data.dva.account_name,
          } : null);
          toast.success('Virtual account created successfully!', {
            style: { background: '#dcfce7', border: '1px solid #86efac', color: '#166534' },
          });
          onCustomerAdded();
        }
      } catch (dvaError) {
        console.error('DVA error:', dvaError);
        toast.error('DVA creation failed. You can retry from the customer card.');
      } finally {
        setDvaLoading(false);
      }
    } catch (error: any) {
      console.error('Error adding customer:', error);
      toast.error(error.message || 'Failed to add customer');
    } finally {
      setLoading(false);
    }
  };

  const computeEditChanges = () => {
    if (!editTarget) return [];
    const changes: { field: string; oldVal: string; newVal: string }[] = [];
    const displayName = getDisplayName();
    
    const compare = (label: string, oldV: string | null, newV: string) => {
      const o = (oldV || '').trim();
      const n = newV.trim();
      if (o !== n) changes.push({ field: label, oldVal: o || '(empty)', newVal: n || '(empty)' });
    };

    compare('Name', editTarget.full_name, displayName);
    compare('Email', editTarget.email, isCommercialOrInstitution ? (contactEmail.trim() || email.trim()) : email.trim());
    compare('Mobile', editTarget.mobile_number, isCommercialOrInstitution ? (contactMobile.trim() || mobileNumber.trim()) : mobileNumber.trim());
    compare('WhatsApp', editTarget.whatsapp_number, isCommercialOrInstitution ? (contactWhatsapp.trim() || whatsappNumber.trim()) : whatsappNumber.trim());
    
    if (isCommercialOrInstitution) {
      compare('Business Name', editTarget.business_name, businessName.trim());
      compare('Contact First Name', editTarget.contact_person_first_name, contactFirstName.trim());
      compare('Contact Last Name', editTarget.contact_person_last_name, contactLastName.trim());
      compare('Contact Position', editTarget.contact_person_position, contactPosition.trim());
      compare('Contact Email', editTarget.contact_person_email, contactEmail.trim());
      compare('Contact Mobile', editTarget.contact_person_mobile, contactMobile.trim());
      compare('Contact WhatsApp', editTarget.contact_person_whatsapp, contactWhatsapp.trim());
    } else {
      compare('Title', editTarget.title, title);
    }

    // Compare property spaces
    let oldSpaces = editTarget.property_spaces;
    if (typeof oldSpaces === 'string') {
      try { oldSpaces = JSON.parse(oldSpaces as any); } catch { oldSpaces = []; }
    }
    const oldSpacesStr = JSON.stringify(Array.isArray(oldSpaces) ? oldSpaces : []);
    const newSpacesStr = JSON.stringify(propertySpaces);
    if (oldSpacesStr !== newSpacesStr) {
      changes.push({
        field: 'Property Spaces',
        oldVal: Array.isArray(oldSpaces) && oldSpaces.length > 0
          ? oldSpaces.map((s: any) => `${s.category} ${s.property_type} (${s.units_occupied})`).join(', ')
          : '(none)',
        newVal: propertySpaces.length > 0
          ? propertySpaces.map(s => `${s.category} ${s.property_type} (${s.units_occupied})`).join(', ')
          : '(none)',
      });
    }

    return changes;
  };

  const handleRegenerateDva = async (customer: Customer) => {
    setRegeneratingDvaCustomerId(customer.id);
    try {
      const res = await supabase.functions.invoke('regenerate-dva', {
        body: { customerId: customer.id },
      });

      if (res.error) {
        console.error('DVA regeneration error:', res.error);
        toast.error('Failed to regenerate virtual account');
        return;
      }

      if (res.data?.success) {
        toast.success(`New virtual account created: ${res.data.new_dva.account_number}`, {
          description: `Old account ${res.data.old_dva?.account_number || 'N/A'} has been archived`,
          duration: 6000,
        });
        onCustomerAdded(); // refresh data
      } else {
        toast.error(res.data?.error || 'Failed to regenerate virtual account');
      }
    } catch (err) {
      console.error('DVA regeneration error:', err);
      toast.error('An error occurred while regenerating the virtual account');
    } finally {
      setRegeneratingDvaCustomerId(null);
      setRegenerateConfirmOpen(false);
      setRegenerateTarget(null);
    }
  };

  const handleViewDvaHistory = async (customer: Customer) => {
    setDvaHistoryCustomer(customer);
    setDvaHistoryOpen(true);
    setDvaHistoryLoading(true);
    try {
      const { data, error } = await supabase
        .from('customer_dva_history')
        .select('*')
        .eq('customer_id', customer.id)
        .order('deactivated_at', { ascending: false });

      if (error) throw error;
      setDvaHistory(data || []);
    } catch (err) {
      console.error('Error fetching DVA history:', err);
      toast.error('Failed to load account history');
    } finally {
      setDvaHistoryLoading(false);
    }
  };

  const initiateEditSave = () => {
    const displayName = getDisplayName();
    if (!displayName.trim() || !editTarget) {
      toast.error('Please enter customer name');
      return;
    }
    const changes = computeEditChanges();
    if (changes.length === 0) {
      toast.info('No changes detected');
      return;
    }
    setEditChanges(changes);
    setEditConfirmOpen(true);
  };

  const handleEditCustomer = async () => {
    const displayName = getDisplayName();
    if (!displayName.trim() || !editTarget) {
      toast.error('Please enter customer name');
      return;
    }

    setLoading(true);
    try {
      const updateData: any = {
        full_name: displayName,
        email: isCommercialOrInstitution ? (contactEmail.trim() || email.trim() || null) : (email.trim() || null),
        whatsapp_number: isCommercialOrInstitution ? (contactWhatsapp.trim() || whatsappNumber.trim() || null) : (whatsappNumber.trim() || null),
        mobile_number: isCommercialOrInstitution ? (contactMobile.trim() || mobileNumber.trim() || null) : (mobileNumber.trim() || null),
        property_spaces: propertySpaces.length > 0 ? propertySpaces : [],
      };

      if (isCommercialOrInstitution) {
        updateData.business_name = businessName.trim() || null;
        updateData.contact_person_first_name = contactFirstName.trim() || null;
        updateData.contact_person_last_name = contactLastName.trim() || null;
        updateData.contact_person_email = contactEmail.trim() || null;
        updateData.contact_person_mobile = contactMobile.trim() || null;
        updateData.contact_person_whatsapp = contactWhatsapp.trim() || null;
        updateData.contact_person_position = contactPosition.trim() || null;
      } else {
        updateData.title = title || null;
      }

      const { error } = await supabase
        .from('customers')
        .update(updateData)
        .eq('id', editTarget.id);

      if (error) throw error;
      toast.success('Customer updated successfully');

      // Log the edit with full change details
      logAdminAction({
        actionType: 'update',
        entityType: 'customer',
        entityId: editTarget.unique_id.toString(),
        details: {
          customer_name: editTarget.full_name,
          changes: editChanges.map(c => ({ field: c.field, from: c.oldVal, to: c.newVal })),
          has_custom_pricing: propertySpaces.some(s => s.custom_price != null && Number(s.custom_price) > 0),
        },
      });

      // Check if name changed and customer has a DVA — auto-regenerate
      const nameChanged = editChanges.some(c => c.field === 'Name' || c.field === 'Business Name');
      
      if (nameChanged && editTarget.paystack_dva_account_number) {
        // Name changed + DVA exists → regenerate DVA for new bank account name
        toast.info('Name changed — regenerating virtual account...', { duration: 4000 });
        setRegeneratingDvaCustomerId(editTarget.id);
        try {
          const res = await supabase.functions.invoke('regenerate-dva', {
            body: { customerId: editTarget.id },
          });
          if (res.data?.success) {
            toast.success(`New virtual account created: ${res.data.new_dva.account_number}`, {
              description: `Old account ${res.data.old_dva?.account_number || 'N/A'} has been archived`,
              duration: 6000,
            });
          } else {
            toast.error(res.data?.error || 'DVA regeneration failed. Use Regenerate button manually.');
          }
        } catch (regenErr) {
          console.error('Auto DVA regeneration error:', regenErr);
          toast.error('DVA regeneration failed. Use the Regenerate button on the customer card.');
        } finally {
          setRegeneratingDvaCustomerId(null);
        }
      } else if (editTarget.paystack_customer_code) {
        // No name change but has Paystack customer — just sync metadata
        setPaystackUpdateLoading(true);
        try {
          const paystackResponse = await supabase.functions.invoke('update-paystack-customer', {
            body: { customerId: editTarget.id },
          });

          if (paystackResponse.error) {
            console.error('Paystack update error:', paystackResponse.error);
            toast.error('Customer updated but Paystack sync failed');
          } else if (paystackResponse.data?.success) {
            toast.success(`Paystack profile synced: ${paystackResponse.data.account_name}`);
          }
        } catch (paystackError) {
          console.error('Paystack update error:', paystackError);
        } finally {
          setPaystackUpdateLoading(false);
        }
      }

      resetForm();
      setEditDialogOpen(false);
      onCustomerAdded();
    } catch (error: any) {
      console.error('Error updating customer:', error);
      toast.error(error.message || 'Failed to update customer');
    } finally {
      setLoading(false);
    }
  };

  const initiateDelete = (customer: Customer) => {
    setDeleteTarget(customer);
    setPasswordDialogOpen(true);
  };

  const handleDeleteCustomer = async () => {
    if (!deleteTarget) return;

    setLoading(true);
    try {
      const { error } = await supabase.from('customers').delete().eq('id', deleteTarget.id);
      if (error) throw error;
      toast.success(`Customer "${deleteTarget.full_name}" deleted`);
      logAdminAction({
        actionType: 'delete',
        entityType: 'customer',
        entityId: deleteTarget.unique_id.toString(),
        details: { customer_name: deleteTarget.full_name },
      });
      setDeleteTarget(null);
      onCustomerDeleted();
    } catch (error: any) {
      console.error('Error deleting customer:', error);
      toast.error(error.message || 'Failed to delete customer');
    } finally {
      setLoading(false);
    }
  };

  const resetForm = () => {
    setTitle('');
    setFullName('');
    setEmail('');
    setWhatsappNumber('');
    setMobileNumber('');
    setBusinessName('');
    setContactFirstName('');
    setContactLastName('');
    setContactEmail('');
    setContactMobile('');
    setContactWhatsapp('');
    setContactPosition('');
    setPropertySpaces([]);
    setNewCustomerId(null);
    setNewCustomerData(null);
    setEditTarget(null);
  };

  const openEditDialog = (customer: Customer) => {
    setEditTarget(customer);
    setTitle(customer.title || '');
    setFullName(customer.full_name);
    setEmail(customer.email || '');
    setWhatsappNumber(customer.whatsapp_number || '');
    setMobileNumber(customer.mobile_number || '');
    setBusinessName(customer.business_name || '');
    setContactFirstName(customer.contact_person_first_name || '');
    setContactLastName(customer.contact_person_last_name || '');
    setContactEmail(customer.contact_person_email || '');
    setContactMobile(customer.contact_person_mobile || '');
    setContactWhatsapp(customer.contact_person_whatsapp || '');
    setContactPosition(customer.contact_person_position || '');
    // Handle both array and double-stringified JSON
    let rawSpaces = customer.property_spaces;
    if (typeof rawSpaces === 'string') {
      try { rawSpaces = JSON.parse(rawSpaces); } catch { rawSpaces = []; }
    }
    const spaces = Array.isArray(rawSpaces) ? rawSpaces.map((s: any) => ({
      category: s.category || '',
      property_type: s.property_type || s.space_name || '',
      units_occupied: s.units_occupied || 1,
      custom_price: s.custom_price != null && Number(s.custom_price) > 0 ? Number(s.custom_price) : null,
    })) : [];
    setPropertySpaces(spaces);
    setEditDialogOpen(true);
  };

  const copyToClipboard = (text: string, label: string = 'Text') => {
    navigator.clipboard.writeText(text);
    toast.success(`${label} copied to clipboard`);
  };

  const PROPERTY_TYPE_OPTIONS: Record<string, string[]> = {
    Residential: ['Self-contained', 'Bungalow', 'Duplex', 'Flat', 'Apartment', 'Penthouse', 'Studio Apartment',
      'Mini-Flat', 'Room', 'Room & Parlour', 'BQ', 'Lounge'],
    Commercial: ['Shop', 'Office', 'School', 'Warehouse', 'Factory', 'Restaurant', 'Hotel', 'Market Stall', 'Supermarket', 'Bank'],
    Institutional: ['Church', 'Mosque', 'Hospital', 'Clinic', 'Government Office', 'NGO', 'Embassy', 'Library', 'Community Center'],
  };

  const addPropertySpace = () => {
    setPropertySpaces([...propertySpaces, { category: '', property_type: '', units_occupied: 1, custom_price: null }]);
  };

  const updatePropertySpace = (index: number, field: 'category' | 'property_type' | 'units_occupied' | 'custom_price', value: string | number | null) => {
    const updated = [...propertySpaces];
    if (field === 'category') {
      updated[index] = { ...updated[index], category: value as string, property_type: '', units_occupied: 1, custom_price: null };
    } else if (field === 'custom_price') {
      updated[index] = { ...updated[index], custom_price: value === '' || value === null ? null : Number(value) };
    } else {
      updated[index] = { ...updated[index], [field]: value };
    }
    setPropertySpaces(updated);
  };

  const removePropertySpace = (index: number) => {
    setPropertySpaces(propertySpaces.filter((_, i) => i !== index));
  };

  if (!selectedHousing) {
    return (
      <Card className="glass border-border/50">
        <CardContent className="flex items-center justify-center py-12">
          <div className="text-center text-muted-foreground">
            <User className="h-12 w-12 mx-auto mb-3 opacity-30" />
            <p className="text-sm">Select a housing number to view customers</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  const renderCustomerFormFields = (isEdit: boolean = false) => (
    <div className="space-y-4">
      {isCommercialOrInstitution ? (
        <>
          {/* Business/Organization Name */}
          <div>
            <label className="text-sm font-medium mb-2 block">Business/Organization Name *</label>
            <Input
              placeholder="Enter business or organization name"
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              className="h-10 bg-muted/30 border-border/50 focus:border-primary/50"
            />
          </div>

          {/* Contact Person Section */}
          <div className="p-3 rounded-lg bg-muted/20 border border-border/30 space-y-3">
            <div className="flex items-center gap-2 mb-1">
              <Briefcase className="h-4 w-4 text-primary" />
              <span className="text-sm font-semibold text-primary">Contact Person</span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium mb-1 block">First Name</label>
                <Input
                  placeholder="First name"
                  value={contactFirstName}
                  onChange={(e) => setContactFirstName(e.target.value)}
                  className="h-9 bg-muted/30 border-border/50 focus:border-primary/50 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium mb-1 block">Last Name</label>
                <Input
                  placeholder="Last name"
                  value={contactLastName}
                  onChange={(e) => setContactLastName(e.target.value)}
                  className="h-9 bg-muted/30 border-border/50 focus:border-primary/50 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="text-xs font-medium mb-1 block">Position</label>
              <Input
                placeholder="e.g. Manager, Director"
                value={contactPosition}
                onChange={(e) => setContactPosition(e.target.value)}
                className="h-9 bg-muted/30 border-border/50 focus:border-primary/50 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-medium mb-1 block">Email</label>
              <Input
                type="email"
                placeholder="contact@business.com"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                className="h-9 bg-muted/30 border-border/50 focus:border-primary/50 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-medium mb-1 block">Mobile Number</label>
              <Input
                placeholder="+234..."
                value={contactMobile}
                onChange={(e) => setContactMobile(e.target.value)}
                className="h-9 bg-muted/30 border-border/50 focus:border-primary/50 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-medium mb-1 block">WhatsApp Number</label>
              <Input
                placeholder="+234..."
                value={contactWhatsapp}
                onChange={(e) => setContactWhatsapp(e.target.value)}
                className="h-9 bg-muted/30 border-border/50 focus:border-primary/50 text-sm"
              />
            </div>
          </div>
        </>
      ) : (
        <>
          {/* Residential: Title + Full Name */}
          <div className="grid grid-cols-[120px_1fr] gap-3">
            <div>
              <label className="text-sm font-medium mb-2 block">Title</label>
              <Select value={title} onValueChange={setTitle}>
                <SelectTrigger className="h-10 bg-muted/30 border-border/50">
                  <SelectValue placeholder="Title" />
                </SelectTrigger>
                <SelectContent>
                  {TITLE_OPTIONS.map((t) => (
                    <SelectItem key={t} value={t}>{t}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-sm font-medium mb-2 block">Full Name *</label>
              <Input
                placeholder="Customer full name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="h-10 bg-muted/30 border-border/50 focus:border-primary/50"
              />
            </div>
          </div>
          <div>
            <label className="text-sm font-medium mb-2 block">Email</label>
            <Input
              type="email"
              placeholder="customer@email.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-10 bg-muted/30 border-border/50 focus:border-primary/50"
            />
          </div>
          <div>
            <label className="text-sm font-medium mb-2 block">WhatsApp Number</label>
            <Input
              placeholder="+234..."
              value={whatsappNumber}
              onChange={(e) => setWhatsappNumber(e.target.value)}
              className="h-10 bg-muted/30 border-border/50 focus:border-primary/50"
            />
          </div>
          <div>
            <label className="text-sm font-medium mb-2 block">Mobile Number</label>
            <Input
              placeholder="+234..."
              value={mobileNumber}
              onChange={(e) => setMobileNumber(e.target.value)}
              className="h-10 bg-muted/30 border-border/50 focus:border-primary/50"
            />
          </div>
        </>
      )}

      {/* Property Spaces */}
      <div className="p-3 rounded-lg bg-muted/20 border border-border/30 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Building className="h-4 w-4 text-primary" />
            <span className="text-sm font-semibold text-primary">Property Spaces & Units</span>
          </div>
          <Button type="button" size="sm" variant="outline" onClick={addPropertySpace} className="gap-1 h-7 text-xs">
            <Plus className="h-3 w-3" />
            Add More
          </Button>
        </div>
        {propertySpaces.length === 0 ? (
          <p className="text-xs text-muted-foreground text-center py-2">No property spaces added. Click "+ Add More" to add.</p>
        ) : (
          <div className="space-y-3">
            {propertySpaces.map((space, index) => (
              <div key={index} className="p-2.5 rounded-md bg-muted/10 border border-border/20 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-muted-foreground">Space {index + 1}</span>
                  <Button type="button" size="icon" variant="ghost" className="h-6 w-6 text-destructive hover:bg-destructive/10" onClick={() => removePropertySpace(index)}>
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </div>
                <div className="grid grid-cols-1 gap-2">
                  <Select value={space.category} onValueChange={(v) => updatePropertySpace(index, 'category', v)}>
                    <SelectTrigger className="h-8 bg-muted/30 border-border/50 text-sm">
                      <SelectValue placeholder="House Category" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Residential">Residential</SelectItem>
                      <SelectItem value="Commercial">Commercial</SelectItem>
                      <SelectItem value="Institutional">Institutional</SelectItem>
                    </SelectContent>
                  </Select>
                  {space.category && (
                    <Select value={space.property_type} onValueChange={(v) => updatePropertySpace(index, 'property_type', v)}>
                      <SelectTrigger className="h-8 bg-muted/30 border-border/50 text-sm">
                        <SelectValue placeholder="Property Type" />
                      </SelectTrigger>
                      <SelectContent>
                        {PROPERTY_TYPE_OPTIONS[space.category]?.map((type) => (
                          <SelectItem key={type} value={type}>{type}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                  {space.property_type && (
                    <>
                      <Input
                        type="number"
                        placeholder="Number of units occupied"
                        min={1}
                        value={space.units_occupied}
                        onChange={(e) => updatePropertySpace(index, 'units_occupied', parseInt(e.target.value) || 1)}
                        className="h-8 bg-muted/30 border-border/50 text-sm"
                      />
                      <div className="relative">
                        <Input
                          type="number"
                          placeholder="Custom price (optional, overrides default)"
                          min={0}
                          value={space.custom_price ?? ''}
                          onChange={(e) => updatePropertySpace(index, 'custom_price', e.target.value)}
                          className="h-8 bg-muted/30 border-border/50 text-sm pl-7"
                        />
                        <span className="absolute left-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">₦</span>
                      </div>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Contact Person - shown when any commercial/institutional space is added */}
      {hasCommercialOrInstitutionalSpaces && !isEdit && !(selectedHousing?.housing_type === 'commercial' || selectedHousing?.housing_type === 'institutional') && (
        <>
          <div>
            <label className="text-sm font-medium mb-2 block">Business/Organization Name *</label>
            <Input
              placeholder="Enter business or organization name"
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              className="h-10 bg-muted/30 border-border/50 focus:border-primary/50"
            />
          </div>
          <div className="p-3 rounded-lg bg-muted/20 border border-border/30 space-y-3">
            <div className="flex items-center gap-2 mb-1">
              <Briefcase className="h-4 w-4 text-primary" />
              <span className="text-sm font-semibold text-primary">Contact Person</span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium mb-1 block">First Name</label>
                <Input
                  placeholder="First name"
                  value={contactFirstName}
                  onChange={(e) => setContactFirstName(e.target.value)}
                  className="h-9 bg-muted/30 border-border/50 focus:border-primary/50 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium mb-1 block">Last Name</label>
                <Input
                  placeholder="Last name"
                  value={contactLastName}
                  onChange={(e) => setContactLastName(e.target.value)}
                  className="h-9 bg-muted/30 border-border/50 focus:border-primary/50 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="text-xs font-medium mb-1 block">Position</label>
              <Input
                placeholder="e.g. Manager, Director"
                value={contactPosition}
                onChange={(e) => setContactPosition(e.target.value)}
                className="h-9 bg-muted/30 border-border/50 focus:border-primary/50 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-medium mb-1 block">Email</label>
              <Input
                type="email"
                placeholder="contact@business.com"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                className="h-9 bg-muted/30 border-border/50 focus:border-primary/50 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-medium mb-1 block">Mobile Number</label>
              <Input
                placeholder="+234..."
                value={contactMobile}
                onChange={(e) => setContactMobile(e.target.value)}
                className="h-9 bg-muted/30 border-border/50 focus:border-primary/50 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-medium mb-1 block">WhatsApp Number</label>
              <Input
                placeholder="+234..."
                value={contactWhatsapp}
                onChange={(e) => setContactWhatsapp(e.target.value)}
                className="h-9 bg-muted/30 border-border/50 focus:border-primary/50 text-sm"
              />
            </div>
          </div>
        </>
      )}

    </div>
  );

  return (
    <>
      <PasswordConfirmDialog
        open={passwordDialogOpen && deleteTarget !== null}
        onOpenChange={(open) => {
          setPasswordDialogOpen(open);
          if (!open) setDeleteTarget(null);
        }}
        onConfirm={handleDeleteCustomer}
        title="Delete Customer"
        description={`Are you sure you want to delete "${deleteTarget?.full_name}"? This will also delete all their bills and payment history.`}
        confirmText="Delete Customer"
      />

      <Card className="glass border-border/50">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 font-display text-base">
                <User className="h-5 w-5 text-primary" />
                Customers
              </CardTitle>
              <CardDescription className="text-xs mt-1">
                at #{selectedHousing.number} ({selectedHousing.housing_subtype})
              </CardDescription>
            </div>
            <Button
              size="sm"
              onClick={() => { resetForm(); setDialogOpen(true); }}
              className="gap-1 bg-primary hover:bg-primary/90 text-primary-foreground"
            >
              <Plus className="h-4 w-4" />
              Add Customer
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-2 mb-4">
            <Filter className="h-4 w-4 text-muted-foreground" />
            <div className="flex gap-1.5 flex-wrap">
              {['all', 'Residential', 'Commercial', 'Institutional'].map((cat) => (
                <button
                  key={cat}
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                    categoryFilter === cat
                      ? cat === 'Residential' ? 'bg-blue-500/20 text-blue-400 ring-1 ring-blue-500/40'
                        : cat === 'Commercial' ? 'bg-amber-500/20 text-amber-400 ring-1 ring-amber-500/40'
                        : cat === 'Institutional' ? 'bg-purple-500/20 text-purple-400 ring-1 ring-purple-500/40'
                        : 'bg-primary/20 text-primary ring-1 ring-primary/40'
                      : 'bg-muted text-muted-foreground hover:bg-muted/80'
                  }`}
                >
                  {cat === 'all' ? 'All' : cat}
                </button>
              ))}
            </div>
          </div>

          {/* Bulk Actions Toolbar */}
          {filteredCustomers.length > 0 && (
            <div className="flex items-center gap-3 mb-4">
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={toggleSelectAll}
                      className="gap-2"
                    >
                      {selectedCustomers.size === filteredCustomers.length ? (
                        <CheckSquare className="h-4 w-4" />
                      ) : (
                        <Square className="h-4 w-4" />
                      )}
                      {selectedCustomers.size > 0 ? `${selectedCustomers.size} Selected` : 'Select All'}
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>
                    <p>{selectedCustomers.size === filteredCustomers.length ? 'Deselect all' : 'Select all customers'}</p>
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>

              <Button
                size="sm"
                variant="outline"
                onClick={() => setAnnouncementsDialogOpen(true)}
                className="gap-2 ml-auto"
              >
                <Megaphone className="h-4 w-4" />
                Announcements
              </Button>

              {selectedCustomers.size > 0 && (
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="default"
                    onClick={handleBulkSendEmail}
                    disabled={bulkSendingEmail}
                    className="gap-2"
                  >
                    {bulkSendingEmail ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                    Email All
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleBulkSendWhatsApp}
                    disabled={bulkSendingWhatsApp}
                    className="gap-2"
                  >
                    {bulkSendingWhatsApp ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <MessageCircle className="h-4 w-4" />
                    )}
                    WhatsApp All
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setSelectedCustomers(new Set())}
                  >
                    Clear
                  </Button>
                </div>
              )}
            </div>
          )}

          {filteredCustomers.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <User className="h-10 w-10 mx-auto mb-2 opacity-30" />
              <p className="text-sm">No customers at this address</p>
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              <AnimatePresence mode="popLayout">
                {filteredCustomers.map((customer) => (
                  <motion.div
                    key={customer.id}
                    layout
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className={`p-4 rounded-lg border transition-all duration-150 ${
                      selectedCustomers.has(customer.id)
                        ? 'bg-primary/10 border-primary'
                        : 'bg-muted/30 border-border/50 hover:bg-muted/50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 mb-3">
                      <div className="flex items-center gap-2">
                        <Checkbox
                          checked={selectedCustomers.has(customer.id)}
                          onCheckedChange={() => toggleCustomerSelection(customer.id)}
                          className="mt-0.5"
                        />
                        <Badge variant="outline" className="text-xs font-mono bg-primary/10 text-primary border-primary/30">
                          ID: {customer.unique_id}
                        </Badge>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-6 w-6"
                          onClick={() => copyToClipboard(customer.unique_id.toString(), 'Customer ID')}
                        >
                          <Copy className="h-3 w-3" />
                        </Button>
                      </div>
                      <TooltipProvider>
                        <div className="flex items-center gap-0.5">
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-muted-foreground hover:text-primary hover:bg-primary/10"
                            onClick={() => openEditDialog(customer)}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-7 w-7 text-blue-500 hover:bg-blue-500/10"
                                onClick={() => sendBillNotification(customer)}
                                disabled={sendingBillNotifyId === customer.id || !customer.email}
                              >
                                {sendingBillNotifyId === customer.id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Mail className="h-3.5 w-3.5" />
                                )}
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>
                              <p>Send bill notification to {customer.email || 'no email'}</p>
                            </TooltipContent>
                          </Tooltip>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-primary hover:bg-primary/10"
                            title="Print Payment Instructions"
                            onClick={() => generatePaymentInstructions(customer)}
                          >
                            <FileDown className="h-3.5 w-3.5" />
                          </Button>
                          {customer.paystack_dva_account_number && (
                            <>
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button
                                    size="icon"
                                    variant="ghost"
                                    className="h-7 w-7 text-green-500 hover:bg-green-500/10"
                                    disabled={!customer.whatsapp_number && !customer.mobile_number}
                                  >
                                    <MessageCircle className="h-3.5 w-3.5" />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-56">
                                  <DropdownMenuLabel className="text-xs">Send via WhatsApp</DropdownMenuLabel>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem onClick={() => sendBillStatementViaWhatsApp(customer)}>
                                    <FileText className="h-3.5 w-3.5 mr-2" />
                                    Bill Statement
                                  </DropdownMenuItem>
                                  {announcements.length > 0 && (
                                    <>
                                      <DropdownMenuSeparator />
                                      <DropdownMenuLabel className="text-[10px] text-muted-foreground">Announcements</DropdownMenuLabel>
                                      {announcements.map((a) => (
                                        <DropdownMenuItem key={a.id} onClick={() => sendAnnouncementViaWhatsApp(customer, a)}>
                                          <Megaphone className="h-3.5 w-3.5 mr-2" />
                                          {a.title}
                                        </DropdownMenuItem>
                                      ))}
                                    </>
                                  )}
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </>
                          )}
                          <CustomerPaymentHistory
                            customerId={customer.id}
                            customerName={customer.business_name || customer.full_name}
                            customerUniqueId={customer.unique_id}
                            customerEmail={customer.email}
                            customerAddress={`No ${selectedHousing?.number || ''}, ${selectedStreetName || ''} street, ${selectedEstateName || ''} estate, Ifako-Ijaiye L. G. A, Lagos state, Nigeria.`}
                          />
                          <JanuaryBillGenerator
                            customerId={customer.id}
                            customerName={customer.full_name}
                            onGenerated={onCustomerDeleted}
                          />
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-destructive hover:bg-destructive/10"
                            onClick={() => initiateDelete(customer)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>

                        </div>
                      </TooltipProvider>
                    </div>
                    
                    <div className="flex items-center gap-2 mb-2">
                      <p className="font-semibold text-sm">{customer.full_name}</p>
                      {whatsappSentCustomers.has(customer.id) && (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <CheckCircle className="h-4 w-4 text-green-500 shrink-0" />
                          </TooltipTrigger>
                          <TooltipContent>
                            <p>WhatsApp bill sent this month</p>
                          </TooltipContent>
                        </Tooltip>
                      )}
                      {(() => {
                        let spaces = customer.property_spaces;
                        if (typeof spaces === 'string') {
                          try { spaces = JSON.parse(spaces as any); } catch { spaces = []; }
                        }
                        const hasCustom = Array.isArray(spaces) && spaces.some((s: any) => s.custom_price != null && Number(s.custom_price) > 0);
                        return hasCustom ? (
                          <Badge className="text-[10px] px-1.5 py-0 bg-orange-500/20 text-orange-500 border border-orange-500/30">
                            <Tag className="h-2.5 w-2.5 mr-0.5" />
                            Custom Price
                          </Badge>
                        ) : null;
                       })()}
                       {Number(customer.unique_id) === DEV_TEST_CUSTOMER_UNIQUE_ID && (
                         <>
                           <Badge className="text-[10px] px-1.5 py-0 bg-amber-500/20 text-amber-600 border border-amber-500/40">
                             Developer Test
                           </Badge>
                           <DevTestReceiptCard devCustomer={customer} compact />
                         </>
                       )}
                      </div>

                    {customer.created_at && (
                      <p className="text-[11px] text-muted-foreground mb-2">
                        Registered: {new Date(customer.created_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                      </p>
                    )}


                    {/* Unpaid Bill Indicator + Reminders */}
                    {(unpaidBillsMap[customer.id] || 0) > 0 && (
                      <div className="mb-2 p-2 rounded-md bg-destructive/10 border border-destructive/30">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-1.5">
                            <AlertCircle className="h-3.5 w-3.5 text-destructive" />
                            <span className="text-xs font-medium text-destructive">
                              Unpaid: ₦{(unpaidBillsMap[customer.id]).toLocaleString()}
                            </span>
                          </div>
                          <div className="flex items-center gap-1">
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-6 px-2 text-[10px] gap-1 text-blue-600 hover:bg-blue-500/10"
                                  onClick={() => sendBillNotification(customer)}
                                  disabled={sendingBillNotifyId === customer.id || !customer.email}
                                >
                                  {sendingBillNotifyId === customer.id ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <Mail className="h-3 w-3" />
                                  )}
                                  Email
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>
                                <p>{customer.email ? `Email bill reminder to ${customer.email}` : 'No email on file'}</p>
                              </TooltipContent>
                            </Tooltip>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-6 px-2 text-[10px] gap-1 text-green-600 hover:bg-green-500/10"
                                  onClick={() => sendPaymentReminderViaWhatsApp(customer)}
                                  disabled={sendingReminderId === customer.id || (!customer.whatsapp_number && !customer.mobile_number)}
                                >
                                  {sendingReminderId === customer.id ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <MessageCircle className="h-3 w-3" />
                                  )}
                                  WhatsApp
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>
                                <p>Send WhatsApp payment reminder</p>
                              </TooltipContent>
                            </Tooltip>
                          </div>
                        </div>
                        {lastReminderMap[customer.id] && (
                          <div className="flex items-center gap-1 mt-1">
                            <Clock className="h-2.5 w-2.5 text-muted-foreground" />
                            <span className="text-[10px] text-muted-foreground">
                              Last reminded: {new Date(lastReminderMap[customer.id]).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' })}
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                    {customer.business_name && (
                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-1">
                        <Briefcase className="h-3 w-3 flex-shrink-0 text-primary" />
                        <span className="truncate">{customer.business_name}</span>
                      </div>
                    )}

                    {/* Contact person info */}
                    {(customer.contact_person_first_name || customer.contact_person_last_name) && (
                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-1">
                        <UserPlus className="h-3 w-3 flex-shrink-0 text-accent" />
                        <span className="truncate">
                          Contact: {customer.contact_person_first_name} {customer.contact_person_last_name}
                          {customer.contact_person_position && ` (${customer.contact_person_position})`}
                        </span>
                      </div>
                    )}
                    
                    <div className="space-y-1 text-xs text-muted-foreground mb-3">
                      {customer.email && (
                        <div className="flex items-center gap-1.5">
                          <Mail className="h-3 w-3 flex-shrink-0" />
                          <span className="truncate">{customer.email}</span>
                        </div>
                      )}
                      {customer.whatsapp_number && (
                        <div className="flex items-center gap-1.5">
                          <Phone className="h-3 w-3 flex-shrink-0 text-green-500" />
                          <span>{customer.whatsapp_number}</span>
                        </div>
                      )}
                      {customer.mobile_number && (
                        <div className="flex items-center gap-1.5">
                          <Phone className="h-3 w-3 flex-shrink-0" />
                          <span>{customer.mobile_number}</span>
                        </div>
                      )}
                    </div>

                    {/* Property Spaces */}
                    {(() => {
                      let spaces = customer.property_spaces;
                      if (typeof spaces === 'string') {
                        try { spaces = JSON.parse(spaces); } catch { spaces = []; }
                      }
                      return Array.isArray(spaces) && spaces.length > 0 ? (
                      <div className="mb-3 p-2.5 rounded-lg bg-muted/20 border border-border/30">
                        <div className="flex items-center gap-1.5 mb-2">
                          <Building className="h-3.5 w-3.5 text-primary" />
                          <span className="text-xs font-semibold text-primary">Property Spaces</span>
                          <Badge variant="secondary" className="text-[10px] px-1.5 py-0 ml-auto">
                            {customer.property_spaces.length}
                          </Badge>
                        </div>
                        <div className="space-y-1.5">
                          {customer.property_spaces.map((space: any, i) => (
                            <div key={i} className="flex items-center justify-between p-1.5 rounded-md bg-background/50 border border-border/20">
                              <div className="flex items-center gap-2 min-w-0">
                                <Badge className={`text-[10px] px-1.5 py-0 border shrink-0 ${
                                  space.category === 'Residential' ? 'bg-blue-500/20 text-blue-400 border-blue-500/30' :
                                  space.category === 'Commercial' ? 'bg-amber-500/20 text-amber-400 border-amber-500/30' :
                                  space.category === 'Institutional' ? 'bg-purple-500/20 text-purple-400 border-purple-500/30' :
                                  'bg-muted text-muted-foreground'
                                }`}>
                                  {space.category || 'N/A'}
                                </Badge>
                                <span className="text-xs font-medium text-foreground truncate">
                                  {space.property_type || space.space_name || `Space ${i + 1}`}
                                </span>
                              </div>
                              <span className="text-xs text-muted-foreground shrink-0 ml-2">{space.units_occupied} unit(s)</span>
                            </div>
                          ))}
                        </div>
                      </div>
                      ) : null;
                    })()}

                    {/* Pre-Onboarding Payments */}
                    <PreOnboardingPayments
                      customerId={customer.id}
                      customerName={customer.full_name}
                      initialMonths={customer.pre_onboarding_paid_months || []}
                      onSaved={onCustomerAdded}
                    />

                    {/* DVA Section */}
                    {customer.paystack_dva_account_number ? (
                      <div className="p-2 rounded-md bg-accent/10 border border-accent/30">
                        <div className="flex items-center justify-between mb-1">
                          <div className="flex items-center gap-1.5">
                            <CreditCard className="h-3.5 w-3.5 text-accent" />
                            <span className="text-xs font-medium text-accent">Virtual Account</span>
                          </div>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-6 px-2 text-[10px] gap-1 text-accent hover:bg-accent/20"
                            disabled={updatingDvaCustomerId === customer.id}
                            onClick={async () => {
                              setUpdatingDvaCustomerId(customer.id);
                              try {
                                const res = await supabase.functions.invoke('update-paystack-customer', {
                                  body: { customerId: customer.id },
                                });
                                if (res.data?.success) {
                                  toast.success(`Account name updated to: ${res.data.account_name}`);
                                  onCustomerAdded(); // refresh
                                } else {
                                  toast.error(res.data?.error || res.data?.message || 'Update failed');
                                }
                              } catch (err) {
                                toast.error('Failed to update account name');
                              } finally {
                                setUpdatingDvaCustomerId(null);
                              }
                            }}
                          >
                            {updatingDvaCustomerId === customer.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <RefreshCw className="h-3 w-3" />
                            )}
                            Update Name
                          </Button>
                        </div>
                        <p className="text-[10px] text-muted-foreground mb-0.5">{customer.paystack_dva_account_name}</p>
                        {/* Name mismatch warning */}
                        {customer.paystack_dva_account_name && (() => {
                          const expectedName = customer.business_name?.trim() || customer.full_name.trim();
                          const dvaName = customer.paystack_dva_account_name.trim();
                          // Compare ignoring case and suffix like " (2)"
                          const normalize = (s: string) => s.replace(/\s*\(\d+\)\s*$/, '').toLowerCase();
                          return normalize(expectedName) !== normalize(dvaName);
                        })() && (
                          <div className="flex items-start gap-1.5 p-1.5 rounded bg-orange-500/10 border border-orange-500/30 mb-1">
                            <CreditCard className="h-3 w-3 text-orange-500 mt-0.5 shrink-0" />
                            <p className="text-[10px] text-orange-600 dark:text-orange-400">
                              <span className="font-semibold">Name mismatch</span> — Bank account name doesn't match customer name. Use <span className="font-semibold">Regenerate</span> to update.
                            </p>
                          </div>
                        )}
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-sm font-mono font-bold">{customer.paystack_dva_account_number}</p>
                            <p className="text-xs text-muted-foreground">{customer.paystack_dva_bank_name}</p>
                          </div>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7"
                            onClick={() => copyToClipboard(customer.paystack_dva_account_number!, 'Account number')}
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                        <div className="flex items-center gap-1 mt-1.5">
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-6 px-2 text-[10px] gap-1 text-destructive hover:bg-destructive/10"
                            disabled={regeneratingDvaCustomerId === customer.id}
                            onClick={() => {
                              setRegenerateTarget(customer);
                              setRegenerateConfirmOpen(true);
                            }}
                          >
                            {regeneratingDvaCustomerId === customer.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <RotateCcw className="h-3 w-3" />
                            )}
                            Regenerate Account
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-6 px-2 text-[10px] gap-1 text-muted-foreground hover:bg-muted"
                            onClick={() => handleViewDvaHistory(customer)}
                          >
                            <History className="h-3 w-3" />
                            History
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="p-2 rounded-md bg-muted/50 border border-border/50">
                        <div className="flex items-center gap-1.5">
                          <Building className="h-3.5 w-3.5 text-muted-foreground" />
                          <span className="text-xs text-muted-foreground">No virtual account</span>
                        </div>
                      </div>
                    )}

                    {/* QR Code */}
                    <div className="p-2 rounded-md bg-primary/5 border border-primary/20 space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <QrCode className="h-3.5 w-3.5 text-primary" />
                          <span className="text-xs font-medium text-primary">Bin QR Code</span>
                        </div>
                        <CustomerQRCode
                          customerId={customer.id}
                          uniqueId={customer.unique_id}
                          customerName={customer.full_name}
                          whatsappNumber={customer.whatsapp_number}
                          mobileNumber={customer.mobile_number}
                          address={selectedHousing ? `No ${selectedHousing.number}${selectedStreetName ? `, ${selectedStreetName} street` : ''}${selectedEstateName ? `, ${selectedEstateName} estate` : ''}` : null}
                        />
                      </div>
                      <QrStatusToggles customer={customer} onUpdated={onCustomerAdded} />
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add Customer Dialog */}
      <Dialog open={dialogOpen} onOpenChange={(open) => { setDialogOpen(open); if (!open) resetForm(); }}>
        <DialogContent className="glass-strong border-border/50 sm:max-w-lg max-h-[90vh]">
          <DialogHeader>
            <DialogTitle className="font-display">Add New Customer</DialogTitle>
            <DialogDescription>
              Add a {isCommercialOrInstitution ? 'commercial/institutional' : 'residential'} customer at #{selectedHousing.number}
            </DialogDescription>
          </DialogHeader>
          
          {newCustomerId ? (
            <div className="py-6 text-center">
              <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-accent/20 flex items-center justify-center">
                <User className="h-8 w-8 text-accent" />
              </div>
              <h3 className="text-lg font-semibold mb-2">Customer Added!</h3>
              <p className="text-muted-foreground mb-3 text-sm">Unique Customer ID:</p>
              <div className="flex items-center justify-center gap-2 mb-4">
                <Badge className="text-xl py-1.5 px-3 font-mono bg-primary/20 text-primary border-primary/30">
                  {newCustomerId}
                </Badge>
                <Button
                  size="icon"
                  variant="outline"
                  onClick={() => copyToClipboard(newCustomerId.toString(), 'Customer ID')}
                >
                  <Copy className="h-4 w-4" />
                </Button>
              </div>

              {dvaLoading ? (
                <div className="p-3 rounded-md bg-muted/50 border border-border/50">
                  <div className="flex items-center justify-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span className="text-sm">Creating virtual account...</span>
                  </div>
                </div>
              ) : newCustomerData?.paystack_dva_account_number ? (
                <div className="p-3 rounded-md bg-green-500/10 border border-green-500/30 text-left">
                  <div className="flex items-center gap-1.5 mb-2">
                    <CreditCard className="h-4 w-4 text-green-600" />
                    <span className="text-sm font-medium text-green-600">Virtual Account Created</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-mono font-bold">{newCustomerData.paystack_dva_account_number}</p>
                      <p className="text-xs text-muted-foreground">{newCustomerData.paystack_dva_bank_name}</p>
                      <p className="text-xs text-green-600 font-medium mt-1">{newCustomerData.paystack_dva_account_name}</p>
                    </div>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => copyToClipboard(newCustomerData.paystack_dva_account_number!, 'Account number')}
                    >
                      <Copy className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ) : null}

              <div className="flex flex-col gap-2 mt-4">
                {newCustomerData && (
                  <Button
                    variant="outline"
                    onClick={() => generatePaymentInstructions(newCustomerData)}
                  >
                    <FileDown className="h-4 w-4 mr-2" />
                    Print Payment Guide
                  </Button>
                )}
                <Button
                  onClick={() => { resetForm(); setDialogOpen(false); }}
                >
                  Close
                </Button>
              </div>
            </div>
          ) : (
            <>
              <ScrollArea className="max-h-[60vh] pr-3">
                <div className="py-4">
                  {renderCustomerFormFields(false)}
                </div>
              </ScrollArea>
              <DialogFooter className="gap-2 sm:gap-0">
                <Button variant="outline" onClick={() => { setDialogOpen(false); resetForm(); }} className="border-border/50">
                  Cancel
                </Button>
                <Button onClick={handleAddCustomer} disabled={loading} className="bg-primary hover:bg-primary/90">
                  {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Add Customer'}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Edit Customer Dialog */}
      <Dialog open={editDialogOpen} onOpenChange={(open) => { setEditDialogOpen(open); if (!open) resetForm(); }}>
        <DialogContent className="glass-strong border-border/50 sm:max-w-lg max-h-[90vh]">
          <DialogHeader>
            <DialogTitle className="font-display">Edit Customer</DialogTitle>
            <DialogDescription>Update customer details</DialogDescription>
          </DialogHeader>
          <ScrollArea className="max-h-[60vh] pr-3">
            <div className="py-4">
              {renderCustomerFormFields(true)}
            </div>
          </ScrollArea>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => { setEditDialogOpen(false); resetForm(); }} className="border-border/50">
              Cancel
            </Button>
            <Button onClick={initiateEditSave} disabled={loading} className="bg-primary hover:bg-primary/90">
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save Changes'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Confirmation Dialog */}
      <Dialog open={editConfirmOpen} onOpenChange={setEditConfirmOpen}>
        <DialogContent className="glass-strong border-border/50 sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display flex items-center gap-2">
              <Pencil className="h-5 w-5 text-primary" />
              Confirm Changes
            </DialogTitle>
            <DialogDescription>
              Review the changes below for <span className="font-semibold text-foreground">{editTarget?.full_name}</span> ({editTarget?.unique_id})
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 max-h-[40vh] overflow-y-auto py-2">
            {editChanges.map((change, i) => (
              <motion.div
                key={i}
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: i * 0.05 }}
                className="p-3 rounded-lg bg-muted/30 border border-border/50"
              >
                <p className="text-xs font-semibold text-primary mb-1">{change.field}</p>
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-destructive line-through">{change.oldVal}</span>
                  <span className="text-muted-foreground">→</span>
                  <span className="text-accent font-medium">{change.newVal}</span>
                </div>
              </motion.div>
            ))}
            {/* DVA name warning when name or business name changes */}
            {editTarget?.paystack_dva_account_number && editChanges.some(c => c.field === 'Name' || c.field === 'Business Name') && (
              <motion.div
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: editChanges.length * 0.05 }}
                className="p-3 rounded-lg bg-orange-500/10 border border-orange-500/30 mt-2"
              >
                <div className="flex items-start gap-2">
                  <CreditCard className="h-4 w-4 text-orange-500 mt-0.5 shrink-0" />
                  <div className="text-xs">
                    <p className="font-semibold text-orange-600 dark:text-orange-400 mb-1">Virtual Account Will Be Regenerated</p>
                    <p className="text-muted-foreground">
                      The bank account name ({editTarget.paystack_dva_account_name}) will be <span className="font-semibold">automatically regenerated</span> with a new account number to reflect the name change. The old account will be archived.
                    </p>
                  </div>
                </div>
              </motion.div>
            )}
          </div>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="outline" onClick={() => setEditConfirmOpen(false)} className="flex-1 border-border/50">
              Go Back
            </Button>
            <Button
              onClick={() => {
                setEditConfirmOpen(false);
                setPasswordDialogOpen(true);
              }}
              className="flex-1 bg-primary hover:bg-primary/90"
            >
              Confirm & Authenticate
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Password confirmation for edit */}
      <PasswordConfirmDialog
        open={passwordDialogOpen && editTarget !== null && deleteTarget === null}
        onOpenChange={(open) => {
          setPasswordDialogOpen(open);
          if (!open) setEditChanges([]);
        }}
        onConfirm={async () => {
          await handleEditCustomer();
        }}
        title="Authenticate to Save"
        description={`Enter your admin password to save changes to ${editTarget?.full_name}.`}
        confirmText="Save Changes"
        variant="primary"
      />

      {/* Regenerate DVA Confirmation Dialog */}
      <Dialog open={regenerateConfirmOpen} onOpenChange={setRegenerateConfirmOpen}>
        <DialogContent className="glass-strong border-border/50 sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-destructive">Regenerate Virtual Account</DialogTitle>
            <DialogDescription>
              This will deactivate the current virtual account for <strong>{regenerateTarget?.full_name}</strong> and create a new one with an updated name.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="p-3 rounded-md bg-destructive/10 border border-destructive/30 text-sm">
              <p className="font-medium text-destructive mb-1">Important:</p>
              <ul className="list-disc list-inside text-xs text-muted-foreground space-y-1">
                <li>The customer will get a <strong>new account number</strong></li>
                <li>The old account number will stop receiving payments</li>
                <li>Transaction history from the old account will be preserved</li>
                <li>Make sure to notify the customer of their new account details</li>
              </ul>
            </div>
            {regenerateTarget?.paystack_dva_account_number && (
              <div className="p-2 rounded-md bg-muted/50 text-xs">
                <p className="text-muted-foreground">Current account:</p>
                <p className="font-mono font-bold">{regenerateTarget.paystack_dva_account_number}</p>
                <p className="text-muted-foreground">{regenerateTarget.paystack_dva_account_name}</p>
              </div>
            )}
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => { setRegenerateConfirmOpen(false); setRegenerateTarget(null); }}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={regeneratingDvaCustomerId !== null}
              onClick={() => regenerateTarget && handleRegenerateDva(regenerateTarget)}
            >
              {regeneratingDvaCustomerId ? (
                <><Loader2 className="h-4 w-4 animate-spin mr-1" />Regenerating...</>
              ) : (
                'Confirm Regeneration'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* DVA History Dialog */}
      <Dialog open={dvaHistoryOpen} onOpenChange={setDvaHistoryOpen}>
        <DialogContent className="glass-strong border-border/50 sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-display">Virtual Account History</DialogTitle>
            <DialogDescription>
              Previous virtual accounts for {dvaHistoryCustomer?.full_name}
            </DialogDescription>
          </DialogHeader>
          <ScrollArea className="max-h-[400px]">
            {dvaHistoryLoading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            ) : dvaHistory.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground text-sm">
                No previous accounts found
              </div>
            ) : (
              <div className="space-y-3">
                {dvaHistoryCustomer?.paystack_dva_account_number && (
                  <div className="p-3 rounded-md bg-accent/10 border border-accent/30">
                    <div className="flex items-center gap-1.5 mb-1">
                      <Badge variant="outline" className="text-[10px] border-accent text-accent">Active</Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">{dvaHistoryCustomer.paystack_dva_account_name}</p>
                    <p className="text-sm font-mono font-bold">{dvaHistoryCustomer.paystack_dva_account_number}</p>
                    <p className="text-xs text-muted-foreground">{dvaHistoryCustomer.paystack_dva_bank_name}</p>
                  </div>
                )}
                {dvaHistory.map((h) => (
                  <div key={h.id} className="p-3 rounded-md bg-muted/50 border border-border/50">
                    <div className="flex items-center gap-1.5 mb-1">
                      <Badge variant="secondary" className="text-[10px]">Deactivated</Badge>
                      <span className="text-[10px] text-muted-foreground">
                        {new Date(h.deactivated_at).toLocaleDateString()} {new Date(h.deactivated_at).toLocaleTimeString()}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">{h.account_name}</p>
                    <p className="text-sm font-mono font-bold">{h.account_number}</p>
                    <p className="text-xs text-muted-foreground">{h.bank_name}</p>
                    {h.deactivation_reason && (
                      <p className="text-[10px] text-muted-foreground mt-1 italic">Reason: {h.deactivation_reason.replace('_', ' ')}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </ScrollArea>
        </DialogContent>
      </Dialog>

      {/* Announcements Dialog */}
      <AnnouncementsManager
        open={announcementsDialogOpen}
        onOpenChange={setAnnouncementsDialogOpen}
        onAnnouncementsChange={setAnnouncements}
      />
    </>
  );
};

export default CustomerManager;
