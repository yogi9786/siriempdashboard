import React, { useState } from 'react';
import {
  Award,
  Calendar,
  CheckCircle2,
  Clock,
  IndianRupee,
  Loader2,
  Phone,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  User,
  Users,
  XCircle,
} from 'lucide-react';
import api from '../../../api/client';
import { useToast } from '../../../context/ToastContext';
import { SCHEMES, DEFAULT_SCHEME } from '../../../constants/schemes';
import { SchemeReminderDatePicker } from '../../../components/shared/schemes/SchemeReminderDatePicker';
import { WhatsAppIcon } from './WhatsAppIcon';

export interface EmployeeSchemeEntry {
  id: number;
  customer_name?: string | null;
  phone_number?: string | null;
  whatsapp_number?: string | null;
  scheme_name?: string | null;
  scheme_amount?: number | null;
  scheme_reminder_date?: string | null;
  notes?: string | null;
  status?: string | null;
  approval_status?: string | null;
  whatsapp_sent?: boolean;
  whatsapp_status?: string | null;
  activity_date?: string | null;
}

interface SchemeCustomerRow {
  customer_name: string;
  phone_number: string;
  whatsapp_number: string;
  scheme_name: string;
  scheme_amount: string;
  scheme_reminder_date: string;
  notes: string;
}

const createEmptySchemeRow = (): SchemeCustomerRow => ({
  customer_name: '',
  phone_number: '',
  whatsapp_number: '',
  scheme_name: DEFAULT_SCHEME,
  scheme_amount: '',
  scheme_reminder_date: '',
  notes: '',
});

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

  const [customerCount, setCustomerCount] = useState<number>(0);
  const [customerRows, setCustomerRows] = useState<SchemeCustomerRow[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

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

  const handleRowChange = (idx: number, field: keyof SchemeCustomerRow, value: string) => {
    setCustomerRows((prev) =>
      prev.map((row, rIdx) => (rIdx === idx ? { ...row, [field]: value } : row))
    );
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
      if (!r.customer_name.trim()) {
        toastError(`Customer #${i + 1}: Please enter customer name.`);
        return;
      }
      if (!r.phone_number.trim()) {
        toastError(`Customer #${i + 1}: Please enter phone number.`);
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
          customer_name: r.customer_name.trim(),
          phone_number: r.phone_number.trim(),
          whatsapp_number: (r.whatsapp_number.trim() || r.phone_number.trim()),
          scheme_name: r.scheme_name,
          scheme_amount: Number(r.scheme_amount),
          scheme_reminder_date: r.scheme_reminder_date || null,
          notes: r.notes.trim() || null,
        });
      }
      success(
        `${customerRows.length} scheme ${customerRows.length > 1 ? 'entries' : 'entry'} saved (Sold status) and queued for WhatsApp.`
      );
      setCustomerCount(0);
      setCustomerRows([]);
      onRefresh();
    } catch (err: any) {
      toastError(err?.response?.data?.detail || 'Failed to save scheme entry.');
    } finally {
      setIsSubmitting(false);
    }
  };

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
            Select how many customers (1, 2, ...) first, then enter scheme details — logged as Sold for WhatsApp dispatch.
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

      {/* Scheme Entry Form: Select Customer 1 / 2 / ... First */}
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
            <span className="font-bold text-[#0F766E]">+ Add Customer</span> above to enter scheme details.
          </div>
        ) : (
          <div className="space-y-4">
            {customerRows.map((row, idx) => (
              <div
                key={idx}
                className="p-4 rounded-2xl bg-[#FAF8F3] border border-[#E6E1D6] space-y-3"
              >
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E6E1D6]">
                  <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#1D1D1B]">
                    <span className="px-2 py-0.5 rounded-full bg-black text-white text-[10px]">
                      #{idx + 1}
                    </span>
                    <span>Customer #{idx + 1} Scheme Details</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemoveRow(idx)}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[#DC2626] hover:underline cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-[11px] font-bold text-[#536B8A] mb-1 flex items-center gap-1">
                      <User className="w-3 h-3" />
                      <span>Customer Name *</span>
                    </label>
                    <input
                      type="text"
                      value={row.customer_name}
                      onChange={(e) => handleRowChange(idx, 'customer_name', e.target.value)}
                      placeholder="Enter customer name"
                      className="w-full text-xs input-luxury-beige rounded-xl px-3 py-2 bg-white"
                      required
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-[#536B8A] mb-1 flex items-center gap-1">
                      <Phone className="w-3 h-3" />
                      <span>Phone Number *</span>
                    </label>
                    <input
                      type="tel"
                      value={row.phone_number}
                      onChange={(e) => handleRowChange(idx, 'phone_number', e.target.value)}
                      placeholder="Enter mobile number"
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
                      onChange={(e) => handleRowChange(idx, 'whatsapp_number', e.target.value)}
                      placeholder="Defaults to phone if empty"
                      className="w-full text-xs input-luxury-beige rounded-xl px-3 py-2 bg-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-[11px] font-bold text-[#536B8A] mb-1 flex items-center gap-1">
                      <Award className="w-3 h-3 text-[#B97855]" />
                      <span>Select Scheme *</span>
                    </label>
                    <select
                      value={row.scheme_name}
                      onChange={(e) => handleRowChange(idx, 'scheme_name', e.target.value)}
                      className="w-full text-xs font-semibold select-luxury-slate rounded-xl px-3 py-2 cursor-pointer bg-white"
                    >
                      {SCHEMES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-[#536B8A] mb-1 flex items-center gap-1">
                      <IndianRupee className="w-3 h-3 text-[#21845F]" />
                      <span>Scheme Amount (₹) *</span>
                    </label>
                    <input
                      type="number"
                      min="1"
                      step="any"
                      value={row.scheme_amount}
                      onChange={(e) => handleRowChange(idx, 'scheme_amount', e.target.value)}
                      placeholder="e.g. 5000"
                      className="w-full text-xs input-luxury-beige rounded-xl px-3 py-2 font-mono bg-white"
                      required
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-[#536B8A] mb-1 flex items-center gap-1">
                      <Calendar className="w-3 h-3 text-[#536B8A]" />
                      <span>Next Due / Reminder Date</span>
                    </label>
                    <SchemeReminderDatePicker
                      value={row.scheme_reminder_date}
                      onChange={(val) => handleRowChange(idx, 'scheme_reminder_date', val)}
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-[#536B8A] mb-1 block">
                    Notes (Optional)
                  </label>
                  <input
                    type="text"
                    value={row.notes}
                    onChange={(e) => handleRowChange(idx, 'notes', e.target.value)}
                    placeholder="Optional scheme notes..."
                    className="w-full text-xs input-luxury-beige rounded-xl px-3 py-2 bg-white"
                  />
                </div>
              </div>
            ))}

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
          </div>
        )}
      </form>

      {/* Schemes Table */}
      <div className="bg-white rounded-2xl border border-[#E6E1D6] overflow-hidden shadow-xs">
        <div className="px-4 py-3 border-b border-[#E6E1D6] bg-[#FAF8F3] flex items-center justify-between">
          <span className="text-xs font-bold text-[#1D1D1B]">
            Your Scheme Entries ({schemes.length})
          </span>
          <span className="text-[11px] text-[#6B665D]">
            WhatsApp Status: Sold template
          </span>
        </div>

        {isLoading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-xs text-[#6B665D]">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Loading scheme entries...</span>
          </div>
        ) : schemes.length === 0 ? (
          <div className="py-12 text-center text-xs text-[#8A8479]">
            No scheme entries yet. Select customers above to add your first scheme entry.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-black text-white text-[11px] font-bold uppercase tracking-wider">
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Scheme</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Reminder</th>
                  <th className="px-4 py-3">Approval</th>
                  <th className="px-4 py-3">WhatsApp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0ECE1] text-xs">
                {schemes.map((row) => {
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
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-[#15803D]">
                        ₹{Number(row.scheme_amount || 0).toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-[11px] text-[#5E5A52]">
                        {row.scheme_reminder_date || '—'}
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
                      <td className="px-4 py-3 whitespace-nowrap text-[11px]">
                        {row.whatsapp_sent ? (
                          <span className="text-[#15803D] font-bold">Sent (Sold)</span>
                        ) : (
                          <span className="text-[#6B665D]">{row.whatsapp_status || 'Queued (Sold)'}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
