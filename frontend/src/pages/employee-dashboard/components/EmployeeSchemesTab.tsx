import React, { useMemo, useState } from 'react';
import {
  Award,
  Calendar,
  CheckCircle2,
  Clock,
  Eye,
  Filter,
  IndianRupee,
  Loader2,
  MapPin,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
  User,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import api from '../../../api/client';
import { useToast } from '../../../context/ToastContext';
import {
  SCHEMES,
  DEFAULT_SCHEME,
  PAYMENT_MODES,
  MEMBER_TYPES,
  getSchemeConfig,
} from '../../../constants/schemes';
import { SchemeReminderDatePicker } from '../../../components/shared/schemes/SchemeReminderDatePicker';
import { WhatsAppIcon } from './WhatsAppIcon';

export interface EmployeeSchemeEntry {
  id: number;
  customer_name?: string | null;
  phone_number?: string | null;
  whatsapp_number?: string | null;
  scheme_name?: string | null;
  scheme_amount?: number | null;
  total_amount?: number | null;
  scheme_reminder_date?: string | null;
  member_type?: string | null;
  group_code?: string | null;
  reg_no?: string | null;
  no_of_instalments?: string | null;
  gold_rate?: string | null;
  gold_weight?: string | null;
  pur_date?: string | null;
  pur_no?: string | null;
  payment_mode?: string | null;
  father_spouse_name?: string | null;
  door_no?: string | null;
  street_details?: string | null;
  area?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  pincode?: string | null;
  phone_1?: string | null;
  phone_2?: string | null;
  mobile_1?: string | null;
  mobile_2?: string | null;
  email_id?: string | null;
  pan_no?: string | null;
  need_sms_1?: boolean;
  need_sms_2?: boolean;
  need_email?: boolean;
  neft?: boolean;
  introducer_id?: string | null;
  introducer_name?: string | null;
  home_collect?: string | null;
  kyc?: string | null;
  scheme_points?: number | null;
  notes?: string | null;
  status?: string | null;
  approval_status?: string | null;
  whatsapp_sent?: boolean;
  whatsapp_status?: string | null;
  activity_date?: string | null;
}

interface SchemeCustomerRow {
  scheme_name: string;
  member_type: string;
  group_code: string;
  reg_no: string;
  no_of_instalments: string;
  scheme_amount: string;
  total_amount: string;
  gold_rate: string;
  gold_weight: string;
  pur_date: string;
  pur_no: string;
  payment_mode: string;
  customer_name: string;
  father_spouse_name: string;
  door_no: string;
  street_details: string;
  area: string;
  city: string;
  state: string;
  country: string;
  pincode: string;
  phone_1: string;
  phone_2: string;
  phone_number: string;
  mobile_2: string;
  whatsapp_number: string;
  email_id: string;
  pan_no: string;
  need_sms_1: boolean;
  need_sms_2: boolean;
  need_email: boolean;
  neft: boolean;
  introducer_id: string;
  introducer_name: string;
  home_collect: string;
  kyc: string;
  scheme_reminder_date: string;
  notes: string;
}

const createEmptySchemeRow = (): SchemeCustomerRow => {
  const todayStr = new Date().toISOString().split('T')[0];
  return {
    scheme_name: '',
    member_type: 'New',
    group_code: '',
    reg_no: '',
    no_of_instalments: '1',
    scheme_amount: '',
    total_amount: '',
    gold_rate: '',
    gold_weight: '',
    pur_date: todayStr,
    pur_no: '',
    payment_mode: 'Cash',
    customer_name: '',
    father_spouse_name: '',
    door_no: '',
    street_details: '',
    area: '',
    city: 'BANGALORE',
    state: 'KARNATAKA',
    country: 'INDIA',
    pincode: '',
    phone_1: '',
    phone_2: '',
    phone_number: '',
    mobile_2: '',
    whatsapp_number: '',
    email_id: '',
    pan_no: '',
    need_sms_1: true,
    need_sms_2: false,
    need_email: false,
    neft: false,
    introducer_id: '',
    introducer_name: '',
    home_collect: 'No',
    kyc: '',
    scheme_reminder_date: '',
    notes: '',
  };
};

interface EmployeeSchemesTabProps {
  schemes: EmployeeSchemeEntry[];
  isLoading: boolean;
  onRefresh: () => void;
}

export const EmployeeSchemesTab: React.FC<EmployeeSchemesTabProps> = ({
  schemes,
  isLoading,
  onRefresh,
}) => {
  const { success, error: toastError } = useToast();

  const [customerCount, setCustomerCount] = useState<number>(1);
  const [customerRows, setCustomerRows] = useState<SchemeCustomerRow[]>(() => [
    createEmptySchemeRow(),
  ]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Tracker Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [schemeFilter, setSchemeFilter] = useState('all');
  const [groupFilter, setGroupFilter] = useState('all');
  const [memberTypeFilter, setMemberTypeFilter] = useState('all');
  const [approvalFilter, setApprovalFilter] = useState('all');
  const [showFilters, setShowFilters] = useState(false);
  const [viewingEntry, setViewingEntry] = useState<EmployeeSchemeEntry | null>(null);

  const handleCountChange = (newCount: number) => {
    const valid = Math.max(0, Math.min(20, newCount));
    setCustomerCount(valid);
    if (valid === 0) {
      setCustomerRows([]);
      return;
    }
    setCustomerRows((prev) => {
      const next = [...prev];
      while (next.length < valid) {
        next.push(createEmptySchemeRow());
      }
      return next.slice(0, valid);
    });
  };

  const updateRow = (idx: number, patch: Partial<SchemeCustomerRow>) => {
    setCustomerRows((prev) =>
      prev.map((row, rIdx) => (rIdx === idx ? { ...row, ...patch } : row))
    );
  };

  const handleSchemeSelectChange = (idx: number, newScheme: string) => {
    if (!newScheme) {
      updateRow(idx, {
        scheme_name: '',
        group_code: '',
        scheme_amount: '',
        total_amount: '',
        no_of_instalments: '1',
        gold_weight: '',
      });
      return;
    }
    const cfg = getSchemeConfig(newScheme);
    const defaultAmt = cfg.amountOptions ? String(cfg.amountOptions[0]) : '';
    updateRow(idx, {
      scheme_name: newScheme,
      group_code: cfg.defaultGroupCode,
      scheme_amount: defaultAmt,
      total_amount: defaultAmt,
      no_of_instalments: '1',
      gold_weight: '',
    });
  };

  const handleAmountOrRateChange = (
    idx: number,
    row: SchemeCustomerRow,
    field: 'scheme_amount' | 'gold_rate' | 'no_of_instalments',
    val: string
  ) => {
    const nextAmt = field === 'scheme_amount' ? val : row.scheme_amount;
    const nextRate = field === 'gold_rate' ? val : row.gold_rate;
    const nextInst = field === 'no_of_instalments' ? val : row.no_of_instalments;
    const cfg = getSchemeConfig(row.scheme_name);

    const amtNum = parseFloat(nextAmt) || 0;
    const rateNum = parseFloat(nextRate) || 0;
    const instNum = Math.max(1, parseInt(nextInst || '1', 10) || 1);

    const patch: Partial<SchemeCustomerRow> = { [field]: val };
    if (cfg.isOneTime) {
      patch.total_amount = nextAmt;
      if (amtNum > 0 && rateNum > 0) {
        patch.gold_weight = (amtNum / rateNum).toFixed(5);
      }
    } else {
      patch.total_amount = amtNum > 0 ? String(amtNum * instNum) : '';
    }
    updateRow(idx, patch);
  };

  const handleRemoveRow = (idx: number) => {
    setCustomerRows((prev) => {
      const next = prev.filter((_, rIdx) => rIdx !== idx);
      setCustomerCount(next.length);
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (customerRows.length === 0) {
      toastError('Please select 1 or more customers first.');
      return;
    }

    for (let i = 0; i < customerRows.length; i++) {
      const r = customerRows[i];
      if (!r.scheme_name) {
        toastError(`Customer #${i + 1}: Please select a Scheme Name.`);
        return;
      }
      if (!r.customer_name.trim()) {
        toastError(`Customer #${i + 1}: Please enter customer name.`);
        return;
      }
      if (!r.phone_number.trim()) {
        toastError(`Customer #${i + 1}: Please enter Mobile 1 / phone number.`);
        return;
      }
      if (!r.scheme_amount || Number(r.scheme_amount) <= 0) {
        toastError(`Customer #${i + 1}: Please enter a valid scheme amount.`);
        return;
      }
    }

    try {
      setIsSubmitting(true);
      for (const r of customerRows) {
        await api.post('/api/v1/employee/schemes', {
          ...r,
          customer_name: r.customer_name.trim(),
          phone_number: r.phone_number.trim(),
          mobile_1: r.phone_number.trim(),
          whatsapp_number: r.whatsapp_number.trim() || r.phone_number.trim(),
          scheme_amount: Number(r.scheme_amount),
          total_amount: Number(r.total_amount || r.scheme_amount),
          scheme_reminder_date: r.scheme_reminder_date || null,
          notes: r.notes.trim() || null,
        });
      }
      success(
        `${customerRows.length} scheme ${customerRows.length > 1 ? 'entries' : 'entry'} saved (Sold status) and queued for WhatsApp.`
      );
      setCustomerCount(1);
      setCustomerRows([createEmptySchemeRow()]);
      onRefresh();
    } catch (err: any) {
      toastError(err?.response?.data?.detail || 'Failed to save scheme entry.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const uniqueGroupCodes = useMemo(() => {
    const set = new Set<string>();
    schemes.forEach((s) => {
      if (s.group_code && s.group_code.trim()) {
        set.add(s.group_code.trim().toUpperCase());
      }
    });
    return Array.from(set).sort();
  }, [schemes]);

  const filteredSchemes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return schemes.filter((s) => {
      if (schemeFilter !== 'all') {
        const sn = (s.scheme_name || '').toUpperCase();
        if (schemeFilter.includes('NIDHI') && !sn.includes('NIDHI')) return false;
        if (schemeFilter.includes('DREAM') && !sn.includes('DREAM')) return false;
        if (schemeFilter.includes('AMBARI') && !sn.includes('AMBARI')) return false;
      }
      if (groupFilter !== 'all') {
        if ((s.group_code || '').toUpperCase() !== groupFilter.toUpperCase()) return false;
      }
      if (memberTypeFilter !== 'all') {
        if ((s.member_type || 'New').toUpperCase() !== memberTypeFilter.toUpperCase()) return false;
      }
      if (approvalFilter !== 'all') {
        if ((s.approval_status || 'PENDING').toUpperCase() !== approvalFilter.toUpperCase()) return false;
      }
      if (q) {
        const hay = [
          s.customer_name,
          s.phone_number,
          s.whatsapp_number,
          s.group_code,
          s.reg_no,
          s.scheme_name,
          s.area,
          s.city,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [schemes, searchQuery, schemeFilter, groupFilter, memberTypeFilter, approvalFilter]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-black text-white rounded-2xl border border-[#2A2A27] p-5 sm:p-6 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#1C1B18] border border-[#3A352A] text-[#F5C563] text-[11px] font-bold mb-2">
            <Award className="w-3.5 h-3.5" />
            <span>Jewellery Savings Schemes</span>
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight">
            Schemes Entry &amp; Tracker
          </h2>
          <p className="text-xs text-[#B6B1A7] mt-0.5">
            Select customers (1, 2, ...), pick a Scheme (Nidhi +2 pts, Dream +5 pts, Ambari +3 pts), and fill the scheme form.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1C1B18] hover:bg-[#2A2822] text-white border border-[#3A352A] text-xs font-bold cursor-pointer transition-colors self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Scheme Entry Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl border border-[#E6E1D6] p-4 sm:p-6 shadow-xs space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-3 border-b border-[#F0ECE1]">
          <div className="sm:w-72">
            <label className="text-[11px] font-bold text-[#536B8A] mb-1 flex items-center gap-1">
              <Users className="w-3.5 h-3.5 text-[#0F766E]" />
              <span>Customers Attended *</span>
            </label>
            <select
              value={customerCount}
              onChange={(e) => handleCountChange(Number(e.target.value))}
              className="w-full text-xs font-bold select-luxury-slate rounded-xl px-3 py-2.5 cursor-pointer"
            >
              <option value={0}>-- Select Customers (1, 2, ...) --</option>
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                <option key={n} value={n}>
                  {n} {n === 1 ? 'Customer' : 'Customers'}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => handleCountChange(customerCount + 1)}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F0FDFA] hover:bg-[#CCFBF1] text-[#0F766E] border border-[#99F6E4] text-xs font-bold cursor-pointer transition-colors self-start sm:self-auto"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>+ Add Customer</span>
          </button>
        </div>

        {customerRows.length === 0 ? (
          <div className="py-8 text-center rounded-xl bg-[#FAF8F3] border border-dashed border-[#D6D0C4] text-xs text-[#6B665D]">
            Select <span className="font-bold text-[#1D1D1B]">1 Customer</span>,{' '}
            <span className="font-bold text-[#1D1D1B]">2 Customers</span>, or click{' '}
            <span className="font-bold text-[#0F766E]">+ Add Customer</span> above to open the scheme entry form.
          </div>
        ) : (
          <div className="space-y-5">
            {customerRows.map((row, idx) => {
              const cfg = getSchemeConfig(row.scheme_name);
              const isExisting = row.member_type === 'Existing';
              return (
                <div
                  key={idx}
                  className="p-4 sm:p-5 rounded-2xl bg-[#FAF8F3] border border-[#E6E1D6] space-y-4"
                >
                  {/* Card Top Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E6E1D6]">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-black text-white text-[11px] font-extrabold">
                        Customer #{idx + 1}
                      </span>
                      {row.scheme_name && (
                        <span className="px-2.5 py-0.5 rounded-full bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A] text-[11px] font-bold">
                          {cfg.badge}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveRow(idx)}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-[#DC2626] hover:underline cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove</span>
                    </button>
                  </div>

                  {/* Row 1: Scheme Name (Always shown first) + Member Type / Group Code / Reg No (Shown after Scheme Name is selected) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className={!row.scheme_name ? 'sm:col-span-2 lg:col-span-2' : 'sm:col-span-2 lg:col-span-1'}>
                      <label className="text-[11px] font-bold text-[#536B8A] mb-1 flex items-center gap-1">
                        <Award className="w-3 h-3 text-[#B97855]" />
                        <span>Scheme Name *</span>
                      </label>
                      <select
                        value={row.scheme_name}
                        onChange={(e) => handleSchemeSelectChange(idx, e.target.value)}
                        className="w-full text-xs font-bold select-luxury-slate rounded-xl px-3 py-2 cursor-pointer bg-white"
                      >
                        <option value="">-- Select Scheme Name --</option>
                        {SCHEMES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>

                    {row.scheme_name && (
                      <>
                        <div>
                          <label className="text-[11px] font-bold text-[#536B8A] mb-1 block">
                            Member Type *
                          </label>
                          <div className="grid grid-cols-3 gap-1 bg-white p-1 rounded-xl border border-[#E2DCCE]">
                            {MEMBER_TYPES.map((mt) => (
                              <button
                                key={mt}
                                type="button"
                                onClick={() => updateRow(idx, { member_type: mt })}
                                className={`py-1.5 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                                  row.member_type === mt
                                    ? 'bg-black text-white'
                                    : 'text-[#5E5A52] hover:bg-[#F5F2EB]'
                                }`}
                              >
                                {mt}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <label className="text-[11px] font-bold text-[#536B8A] mb-1 block">
                            Group Code *
                          </label>
                          <input
                            type="text"
                            value={row.group_code}
                            onChange={(e) =>
                              updateRow(idx, { group_code: e.target.value.toUpperCase() })
                            }
                            placeholder={cfg.defaultGroupCode}
                            className="w-full text-xs input-luxury-beige rounded-xl px-3 py-2 bg-white font-mono uppercase"
                          />
                        </div>

                        <div>
                          <label className="text-[11px] font-bold text-[#536B8A] mb-1 block">
                            Reg No / Savings No
                          </label>
                          <input
                            type="text"
                            value={row.reg_no}
                            onChange={(e) => updateRow(idx, { reg_no: e.target.value })}
                            placeholder="e.g. 772"
                            className="w-full text-xs input-luxury-beige rounded-xl px-3 py-2 bg-white font-mono"
                          />
                        </div>
                      </>
                    )}
                  </div>

                  {!row.scheme_name ? (
                    <div className="py-6 text-center rounded-xl bg-white border border-dashed border-[#D6D0C4] text-xs text-[#6B665D]">
                      Please select a <span className="font-bold text-[#1D1D1B]">Scheme Name</span> above to open its complete entry form.
                    </div>
                  ) : (
                    <>

                  {/* Row 2: Scheme-Specific Plan & Payment Details */}
                  <div className="p-3.5 rounded-xl bg-white border border-[#E6E1D6] space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#1D1D1B]">
                        {cfg.isOneTime
                          ? 'One-Time Payment & Gold Weight Details (Nidhi)'
                          : 'Monthly Instalment & Amount Details'}
                      </span>
                      <span className="text-[11px] text-[#6B665D]">{cfg.description}</span>
                    </div>

                    {cfg.isOneTime ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                        <div>
                          <label className="text-[11px] font-bold text-[#536B8A] mb-1 block">
                            Purchase Date
                          </label>
                          <input
                            type="date"
                            value={row.pur_date}
                            onChange={(e) => updateRow(idx, { pur_date: e.target.value })}
                            className="w-full text-xs input-luxury-beige rounded-xl px-3 py-2 bg-white"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-bold text-[#536B8A] mb-1 block">
                            Purchase No
                          </label>
                          <input
                            type="text"
                            value={row.pur_no}
                            onChange={(e) => updateRow(idx, { pur_no: e.target.value })}
                            placeholder="Pur No"
                            className="w-full text-xs input-luxury-beige rounded-xl px-3 py-2 bg-white font-mono"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-bold text-[#536B8A] mb-1 flex items-center gap-1">
                            <IndianRupee className="w-3 h-3 text-[#21845F]" />
                            <span>Amount (₹) *</span>
                          </label>
                          <input
                            type="number"
                            min="1"
                            step="any"
                            value={row.scheme_amount}
                            onChange={(e) =>
                              handleAmountOrRateChange(idx, row, 'scheme_amount', e.target.value)
                            }
                            placeholder="e.g. 500000"
                            className="w-full text-xs input-luxury-beige rounded-xl px-3 py-2 font-mono bg-white"
                            required
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-bold text-[#536B8A] mb-1 block">
                            Rate (₹/g)
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={row.gold_rate}
                            onChange={(e) =>
                              handleAmountOrRateChange(idx, row, 'gold_rate', e.target.value)
                            }
                            placeholder="e.g. 11669"
                            className="w-full text-xs input-luxury-beige rounded-xl px-3 py-2 font-mono bg-white"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-bold text-[#536B8A] mb-1 block">
                            Weight (g)
                          </label>
                          <input
                            type="text"
                            value={row.gold_weight}
                            onChange={(e) => updateRow(idx, { gold_weight: e.target.value })}
                            placeholder="Auto or manual"
                            className="w-full text-xs input-luxury-beige rounded-xl px-3 py-2 font-mono bg-white"
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <div>
                          <label className="text-[11px] font-bold text-[#536B8A] mb-1 flex items-center gap-1">
                            <IndianRupee className="w-3 h-3 text-[#21845F]" />
                            <span>Amount (₹) *</span>
                          </label>
                          <select
                            value={row.scheme_amount}
                            onChange={(e) =>
                              handleAmountOrRateChange(idx, row, 'scheme_amount', e.target.value)
                            }
                            className="w-full text-xs font-bold select-luxury-slate rounded-xl px-3 py-2 font-mono bg-white cursor-pointer"
                          >
                            {(cfg.amountOptions || []).map((amt) => (
                              <option key={amt} value={String(amt)}>
                                ₹{amt.toLocaleString('en-IN')}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="text-[11px] font-bold text-[#536B8A] mb-1 block">
                            No. of Instalments
                          </label>
                          <input
                            type="number"
                            min="1"
                            max="36"
                            value={row.no_of_instalments}
                            onChange={(e) =>
                              handleAmountOrRateChange(
                                idx,
                                row,
                                'no_of_instalments',
                                e.target.value
                              )
                            }
                            className="w-full text-xs input-luxury-beige rounded-xl px-3 py-2 font-mono bg-white"
                          />
                        </div>

                        <div>
                          <label className="text-[11px] font-bold text-[#536B8A] mb-1 block">
                            Rate (₹/g)
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={row.gold_rate}
                            onChange={(e) =>
                              handleAmountOrRateChange(idx, row, 'gold_rate', e.target.value)
                            }
                            placeholder="e.g. 11669"
                            className="w-full text-xs input-luxury-beige rounded-xl px-3 py-2 font-mono bg-white"
                          />
                        </div>

                        <div>
                          <label className="text-[11px] font-bold text-[#536B8A] mb-1 flex items-center gap-1">
                            <Calendar className="w-3 h-3 text-[#536B8A]" />
                            <span>Next Due / Reminder Date</span>
                          </label>
                          <SchemeReminderDatePicker
                            value={row.scheme_reminder_date}
                            onChange={(val) => updateRow(idx, { scheme_reminder_date: val })}
                          />
                        </div>
                      </div>
                    )}

                    {/* Payment Mode & Total Amount (No GST) */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[#F0ECE1]">
                      <div>
                        <label className="text-[11px] font-bold text-[#536B8A] mb-1 block">
                          Mode of Payment *
                        </label>
                        <select
                          value={row.payment_mode}
                          onChange={(e) => updateRow(idx, { payment_mode: e.target.value })}
                          className="w-full text-xs font-semibold select-luxury-slate rounded-xl px-3 py-2 bg-white cursor-pointer"
                        >
                          {PAYMENT_MODES.map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="text-[11px] font-bold text-[#15803D] mb-1 flex items-center gap-1">
                          <IndianRupee className="w-3 h-3" />
                          <span>Total Amount Paid (₹) *</span>
                        </label>
                        <input
                          type="number"
                          min="1"
                          step="any"
                          value={row.total_amount}
                          onChange={(e) => updateRow(idx, { total_amount: e.target.value })}
                          placeholder="Total amount"
                          className="w-full text-xs input-luxury-beige rounded-xl px-3 py-2 font-mono font-bold bg-[#F0FDF4] text-[#15803D]"
                          required
                        />
                      </div>

                      {cfg.isOneTime ? (
                        <div>
                          <label className="text-[11px] font-bold text-[#536B8A] mb-1 block">
                            KYC Status / Reference
                          </label>
                          <input
                            type="text"
                            value={row.kyc}
                            onChange={(e) => updateRow(idx, { kyc: e.target.value })}
                            placeholder="Aadhaar / PAN verified"
                            className="w-full text-xs input-luxury-beige rounded-xl px-3 py-2 bg-white"
                          />
                        </div>
                      ) : (
                        <div className="flex items-end">
                          <div className="w-full px-3 py-2 rounded-xl bg-[#FAF8F3] border border-[#E6E1D6] text-[11px] text-[#5E5A52]">
                            {row.no_of_instalments || 1} instalment(s) × ₹
                            {Number(row.scheme_amount || 0).toLocaleString('en-IN')}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Row 3: Customer & Contact Details */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label className="text-[11px] font-bold text-[#536B8A] mb-1 flex items-center gap-1">
                        <User className="w-3 h-3" />
                        <span>Customer Name *</span>
                      </label>
                      <input
                        type="text"
                        value={row.customer_name}
                        onChange={(e) => updateRow(idx, { customer_name: e.target.value })}
                        placeholder="Full name"
                        className="w-full text-xs input-luxury-beige rounded-xl px-3 py-2 bg-white"
                        required
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-[#536B8A] mb-1 block">
                        {isExisting ? 'Alias / Nominee Name' : 'Father / Spouse Name'}
                      </label>
                      <input
                        type="text"
                        value={row.father_spouse_name}
                        onChange={(e) => updateRow(idx, { father_spouse_name: e.target.value })}
                        placeholder={isExisting ? 'Nominee name' : 'Father / Spouse name'}
                        className="w-full text-xs input-luxury-beige rounded-xl px-3 py-2 bg-white"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-[#536B8A] mb-1 flex items-center gap-1">
                        <Phone className="w-3 h-3" />
                        <span>Mobile 1 *</span>
                      </label>
                      <input
                        type="tel"
                        value={row.phone_number}
                        onChange={(e) => updateRow(idx, { phone_number: e.target.value })}
                        placeholder="Primary mobile"
                        className="w-full text-xs input-luxury-beige rounded-xl px-3 py-2 bg-white"
                        required
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-[#1E7E34] mb-1 flex items-center gap-1">
                        <WhatsAppIcon className="w-3 h-3 text-[#25D366]" />
                        <span>WhatsApp Number</span>
                      </label>
                      <input
                        type="tel"
                        value={row.whatsapp_number}
                        onChange={(e) => updateRow(idx, { whatsapp_number: e.target.value })}
                        placeholder="Defaults to Mobile 1"
                        className="w-full text-xs input-luxury-beige rounded-xl px-3 py-2 bg-white"
                      />
                    </div>
                  </div>

                  {/* Row 4: Address Details */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label className="text-[11px] font-bold text-[#536B8A] mb-1 block">
                        Door No
                      </label>
                      <input
                        type="text"
                        value={row.door_no}
                        onChange={(e) => updateRow(idx, { door_no: e.target.value })}
                        placeholder="e.g. #81, 6th Cross"
                        className="w-full text-xs input-luxury-beige rounded-xl px-3 py-2 bg-white"
                      />
                    </div>

                    <div className="lg:col-span-2">
                      <label className="text-[11px] font-bold text-[#536B8A] mb-1 block">
                        Street Details
                      </label>
                      <input
                        type="text"
                        value={row.street_details}
                        onChange={(e) => updateRow(idx, { street_details: e.target.value })}
                        placeholder="Street / Layout"
                        className="w-full text-xs input-luxury-beige rounded-xl px-3 py-2 bg-white"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-[#536B8A] mb-1 flex items-center gap-1">
                        <MapPin className="w-3 h-3" />
                        <span>Area</span>
                      </label>
                      <input
                        type="text"
                        value={row.area}
                        onChange={(e) => updateRow(idx, { area: e.target.value })}
                        placeholder="e.g. YELAHANKA"
                        className="w-full text-xs input-luxury-beige rounded-xl px-3 py-2 bg-white"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-[#536B8A] mb-1 block">
                        City
                      </label>
                      <input
                        type="text"
                        value={row.city}
                        onChange={(e) => updateRow(idx, { city: e.target.value })}
                        placeholder="BANGALORE"
                        className="w-full text-xs input-luxury-beige rounded-xl px-3 py-2 bg-white"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-[#536B8A] mb-1 block">
                        State
                      </label>
                      <input
                        type="text"
                        value={row.state}
                        onChange={(e) => updateRow(idx, { state: e.target.value })}
                        placeholder="KARNATAKA"
                        className="w-full text-xs input-luxury-beige rounded-xl px-3 py-2 bg-white"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-[#536B8A] mb-1 block">
                        Country
                      </label>
                      <input
                        type="text"
                        value={row.country}
                        onChange={(e) => updateRow(idx, { country: e.target.value })}
                        placeholder="INDIA"
                        className="w-full text-xs input-luxury-beige rounded-xl px-3 py-2 bg-white"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-[#536B8A] mb-1 block">
                        Pincode
                      </label>
                      <input
                        type="text"
                        value={row.pincode}
                        onChange={(e) => updateRow(idx, { pincode: e.target.value })}
                        placeholder="560064"
                        className="w-full text-xs input-luxury-beige rounded-xl px-3 py-2 bg-white font-mono"
                      />
                    </div>
                  </div>

                  {/* Row 5: Secondary Contacts, PAN, Introducer, Home Collect */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label className="text-[11px] font-bold text-[#536B8A] mb-1 block">
                        Mobile 2 (Optional)
                      </label>
                      <input
                        type="tel"
                        value={row.mobile_2}
                        onChange={(e) => updateRow(idx, { mobile_2: e.target.value })}
                        placeholder="Alternate mobile"
                        className="w-full text-xs input-luxury-beige rounded-xl px-3 py-2 bg-white"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-[#536B8A] mb-1 block">
                        Email ID
                      </label>
                      <input
                        type="email"
                        value={row.email_id}
                        onChange={(e) => updateRow(idx, { email_id: e.target.value })}
                        placeholder="customer@email.com"
                        className="w-full text-xs input-luxury-beige rounded-xl px-3 py-2 bg-white"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-[#536B8A] mb-1 block">
                        PAN No
                      </label>
                      <input
                        type="text"
                        value={row.pan_no}
                        onChange={(e) =>
                          updateRow(idx, { pan_no: e.target.value.toUpperCase() })
                        }
                        placeholder="ABCDE1234F"
                        className="w-full text-xs input-luxury-beige rounded-xl px-3 py-2 bg-white font-mono uppercase"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-[#536B8A] mb-1 block">
                        Home Collect
                      </label>
                      <select
                        value={row.home_collect}
                        onChange={(e) => updateRow(idx, { home_collect: e.target.value })}
                        className="w-full text-xs font-semibold select-luxury-slate rounded-xl px-3 py-2 bg-white cursor-pointer"
                      >
                        <option value="No">No</option>
                        <option value="Yes">Yes</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-[#536B8A] mb-1 block">
                        Introducer ID
                      </label>
                      <input
                        type="text"
                        value={row.introducer_id}
                        onChange={(e) => updateRow(idx, { introducer_id: e.target.value })}
                        placeholder="Introducer ID"
                        className="w-full text-xs input-luxury-beige rounded-xl px-3 py-2 bg-white"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-[#536B8A] mb-1 block">
                        Introducer Name
                      </label>
                      <input
                        type="text"
                        value={row.introducer_name}
                        onChange={(e) => updateRow(idx, { introducer_name: e.target.value })}
                        placeholder="Introducer name"
                        className="w-full text-xs input-luxury-beige rounded-xl px-3 py-2 bg-white"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="text-[11px] font-bold text-[#536B8A] mb-1 block">
                        Remarks / Notes
                      </label>
                      <input
                        type="text"
                        value={row.notes}
                        onChange={(e) => updateRow(idx, { notes: e.target.value })}
                        placeholder="Optional scheme remarks..."
                        className="w-full text-xs input-luxury-beige rounded-xl px-3 py-2 bg-white"
                      />
                    </div>
                  </div>

                  {/* Checkboxes: Need SMS / Need Email / NEFT */}
                  <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-[#1D1D1B]">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={row.need_sms_1}
                        onChange={(e) => updateRow(idx, { need_sms_1: e.target.checked })}
                        className="rounded border-[#D6D0C4]"
                      />
                      <span className="font-semibold">Need SMS (Mobile 1)</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={row.need_sms_2}
                        onChange={(e) => updateRow(idx, { need_sms_2: e.target.checked })}
                        className="rounded border-[#D6D0C4]"
                      />
                      <span className="font-semibold">Need SMS (Mobile 2)</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={row.need_email}
                        onChange={(e) => updateRow(idx, { need_email: e.target.checked })}
                        className="rounded border-[#D6D0C4]"
                      />
                      <span className="font-semibold">Need Email</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={row.neft}
                        onChange={(e) => updateRow(idx, { neft: e.target.checked })}
                        className="rounded border-[#D6D0C4]"
                      />
                      <span className="font-semibold">NEFT</span>
                    </label>
                  </div>
                    </>
                  )}
                </div>
              );
            })}

            {customerRows.some((r) => Boolean(r.scheme_name)) && (
              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#0D9488] text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50 transition-colors"
                >
                  {isSubmitting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {isSubmitting
                      ? 'Saving...'
                      : `Save ${customerRows.length} Scheme ${customerRows.length > 1 ? 'Entries' : 'Entry'} (Sold)`}
                  </span>
                </button>
              </div>
            )}
          </div>
        )}
      </form>

      {/* Schemes Tracker + Filters */}
      <div className="bg-white rounded-2xl border border-[#E6E1D6] overflow-hidden shadow-xs">
        <div className="px-4 py-3 border-b border-[#E6E1D6] bg-[#FAF8F3] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-[#1D1D1B]">
              Your Scheme Entries ({filteredSchemes.length})
            </span>
            <span className="text-[11px] text-[#6B665D] hidden sm:inline">
              • WhatsApp Status: Sold template
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowFilters((p) => !p)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-[#D6D0C4] text-xs font-bold text-[#1D1D1B] hover:bg-[#F5F2EB] cursor-pointer"
          >
            <Filter className="w-3.5 h-3.5 text-[#0F766E]" />
            <span>Filters</span>
          </button>
        </div>

        {showFilters && (
          <div className="p-4 border-b border-[#F0ECE1] bg-[#FDFBF7] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#8A8479] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search customer, mobile, reg no..."
                className="w-full text-xs input-luxury-beige rounded-xl pl-8 pr-3 py-2 bg-white"
              />
            </div>

            <select
              value={schemeFilter}
              onChange={(e) => setSchemeFilter(e.target.value)}
              className="text-xs font-semibold select-luxury-slate rounded-xl px-3 py-2 bg-white cursor-pointer"
            >
              <option value="all">All Schemes</option>
              {SCHEMES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <select
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
              className="text-xs font-semibold select-luxury-slate rounded-xl px-3 py-2 bg-white cursor-pointer"
            >
              <option value="all">All Group IDs / Codes</option>
              {uniqueGroupCodes.map((gc) => (
                <option key={gc} value={gc}>
                  {gc}
                </option>
              ))}
            </select>

            <select
              value={memberTypeFilter}
              onChange={(e) => setMemberTypeFilter(e.target.value)}
              className="text-xs font-semibold select-luxury-slate rounded-xl px-3 py-2 bg-white cursor-pointer"
            >
              <option value="all">All Member Types</option>
              {MEMBER_TYPES.map((mt) => (
                <option key={mt} value={mt}>
                  {mt}
                </option>
              ))}
            </select>

            <select
              value={approvalFilter}
              onChange={(e) => setApprovalFilter(e.target.value)}
              className="text-xs font-semibold select-luxury-slate rounded-xl px-3 py-2 bg-white cursor-pointer"
            >
              <option value="all">All Approvals</option>
              <option value="PENDING">Pending</option>
              <option value="APPROVED">Approved</option>
              <option value="REJECTED">Rejected</option>
            </select>
          </div>
        )}

        {isLoading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-xs text-[#6B665D]">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Loading scheme entries...</span>
          </div>
        ) : filteredSchemes.length === 0 ? (
          <div className="py-12 text-center text-xs text-[#8A8479]">
            No scheme entries found matching your filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-black text-white text-[11px] font-bold uppercase tracking-wider">
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Scheme &amp; Group</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Points</th>
                  <th className="px-4 py-3">Approval</th>
                  <th className="px-4 py-3 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0ECE1] text-xs">
                {filteredSchemes.map((row) => {
                  const appStatus = (row.approval_status || 'PENDING').toUpperCase();
                  return (
                    <tr key={row.id} className="hover:bg-[#FAF8F5]">
                      <td className="px-4 py-3 whitespace-nowrap font-mono text-[11px] text-[#5E5A52]">
                        {row.activity_date || '—'}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-bold text-[#1D1D1B]">{row.customer_name || 'Customer'}</p>
                        <p className="text-[11px] text-[#6B665D] font-mono">
                          {row.phone_number || row.whatsapp_number || 'No phone'}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A]">
                          {row.scheme_name || 'Scheme'}
                        </span>
                        <div className="text-[10.5px] text-[#6B665D] mt-1 font-mono">
                          {row.group_code ? `Grp: ${row.group_code}` : ''}
                          {row.reg_no ? ` • Reg: ${row.reg_no}` : ''}
                          {row.member_type ? ` • ${row.member_type}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-[#15803D]">
                        ₹{Number(row.total_amount || row.scheme_amount || 0).toLocaleString('en-IN')}
                        <div className="text-[10px] text-[#6B665D] font-sans font-normal">
                          {row.payment_mode || 'Cash'}
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {appStatus === 'APPROVED' ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0] text-[11px] font-bold">
                            +{row.scheme_points ?? 0} pts
                          </span>
                        ) : appStatus === 'REJECTED' ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] text-[11px] font-bold">
                            0 pts
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A] text-[11px] font-bold">
                            0 pts (Pending)
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {appStatus === 'APPROVED' ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#15803D]">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Approved
                          </span>
                        ) : appStatus === 'REJECTED' ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#DC2626]">
                            <XCircle className="w-3.5 h-3.5" />
                            Rejected
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#D97706]">
                            <Clock className="w-3.5 h-3.5" />
                            Pending
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setViewingEntry(row)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FAF8F3] hover:bg-[#EFECE3] border border-[#D6D0C4] text-[11px] font-bold text-[#1D1D1B] cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>View</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* View Scheme Entry Modal */}
      {viewingEntry && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E6E1D6] max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-xl">
            <div className="px-5 py-4 border-b border-[#E6E1D6] bg-black text-white flex items-center justify-between sticky top-0">
              <div>
                <h3 className="text-sm font-bold">{viewingEntry.scheme_name}</h3>
                <p className="text-[11px] text-[#B6B1A7]">
                  {viewingEntry.customer_name} • {viewingEntry.activity_date}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingEntry(null)}
                className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div><span className="font-bold text-[#6B665D]">Member Type:</span> {viewingEntry.member_type || 'New'}</div>
              <div><span className="font-bold text-[#6B665D]">Group Code / Reg No:</span> {viewingEntry.group_code || '—'} / {viewingEntry.reg_no || '—'}</div>
              <div><span className="font-bold text-[#6B665D]">Amount:</span> ₹{Number(viewingEntry.scheme_amount || 0).toLocaleString('en-IN')}</div>
              <div><span className="font-bold text-[#6B665D]">Total Paid:</span> ₹{Number(viewingEntry.total_amount || viewingEntry.scheme_amount || 0).toLocaleString('en-IN')} ({viewingEntry.payment_mode || 'Cash'})</div>
              {viewingEntry.no_of_instalments && <div><span className="font-bold text-[#6B665D]">Instalments:</span> {viewingEntry.no_of_instalments}</div>}
              {viewingEntry.gold_rate && <div><span className="font-bold text-[#6B665D]">Gold Rate:</span> ₹{viewingEntry.gold_rate}</div>}
              {viewingEntry.gold_weight && <div><span className="font-bold text-[#6B665D]">Weight:</span> {viewingEntry.gold_weight} g</div>}
              {viewingEntry.pur_date && <div><span className="font-bold text-[#6B665D]">Pur Date / No:</span> {viewingEntry.pur_date} / {viewingEntry.pur_no || '—'}</div>}
              <div><span className="font-bold text-[#6B665D]">Mobile 1:</span> {viewingEntry.phone_number || '—'}</div>
              {viewingEntry.mobile_2 && <div><span className="font-bold text-[#6B665D]">Mobile 2:</span> {viewingEntry.mobile_2}</div>}
              {viewingEntry.father_spouse_name && <div><span className="font-bold text-[#6B665D]">Father/Spouse/Nominee:</span> {viewingEntry.father_spouse_name}</div>}
              {viewingEntry.email_id && <div><span className="font-bold text-[#6B665D]">Email:</span> {viewingEntry.email_id}</div>}
              {viewingEntry.pan_no && <div><span className="font-bold text-[#6B665D]">PAN No:</span> {viewingEntry.pan_no}</div>}
              <div><span className="font-bold text-[#6B665D]">Home Collect:</span> {viewingEntry.home_collect || 'No'}</div>
              {(viewingEntry.door_no || viewingEntry.street_details || viewingEntry.area || viewingEntry.city) && (
                <div className="sm:col-span-2">
                  <span className="font-bold text-[#6B665D]">Address:</span>{' '}
                  {[viewingEntry.door_no, viewingEntry.street_details, viewingEntry.area, viewingEntry.city, viewingEntry.state, viewingEntry.pincode].filter(Boolean).join(', ')}
                </div>
              )}
              {(viewingEntry.introducer_id || viewingEntry.introducer_name) && (
                <div className="sm:col-span-2">
                  <span className="font-bold text-[#6B665D]">Introducer:</span> {viewingEntry.introducer_id} {viewingEntry.introducer_name}
                </div>
              )}
              {viewingEntry.notes && (
                <div className="sm:col-span-2">
                  <span className="font-bold text-[#6B665D]">Remarks:</span> {viewingEntry.notes}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
