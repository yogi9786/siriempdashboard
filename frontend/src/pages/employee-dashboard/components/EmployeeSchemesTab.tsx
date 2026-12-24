import React, { useState } from 'react';
import {
  Award,
  Calendar,
  CheckCircle2,
  Clock,
  IndianRupee,
  Loader2,
  Phone,
  RefreshCw,
  Send,
  User,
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

  const [customerName, setCustomerName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [schemeName, setSchemeName] = useState<string>(DEFAULT_SCHEME);
  const [schemeAmount, setSchemeAmount] = useState('');
  const [reminderDate, setReminderDate] = useState('');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim()) {
      toastError('Please enter customer name.');
      return;
    }
    if (!schemeName.trim()) {
      toastError('Please select a scheme.');
      return;
    }
    if (!schemeAmount || Number(schemeAmount) <= 0) {
      toastError('Please enter a valid scheme amount.');
      return;
    }

    try {
      setIsSubmitting(true);
      await api.post('/api/v1/employee/schemes', {
        customer_name: customerName.trim(),
        phone_number: phoneNumber.trim() || null,
        whatsapp_number: (whatsappNumber.trim() || phoneNumber.trim()) || null,
        scheme_name: schemeName,
        scheme_amount: Number(schemeAmount),
        scheme_reminder_date: reminderDate || null,
        notes: notes.trim() || null,
      });
      success('Scheme entry saved (Sold status) and queued for WhatsApp.');
      setCustomerName('');
      setPhoneNumber('');
      setWhatsappNumber('');
      setSchemeName(DEFAULT_SCHEME);
      setSchemeAmount('');
      setReminderDate('');
      setNotes('');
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
            Quick customer scheme enrollment — logged directly as Sold for WhatsApp dispatch.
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

      {/* Scheme Entry Form (Customer-only fields) */}
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl border border-[#E6E1D6] p-4 sm:p-6 shadow-xs space-y-4"
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="text-[11px] font-bold text-[#536B8A] mb-1 flex items-center gap-1">
              <User className="w-3 h-3" />
              <span>Customer Name *</span>
            </label>
            <input
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Enter customer name"
              className="w-full text-xs input-luxury-beige rounded-xl px-3 py-2"
              required
            />
          </div>

          <div>
            <label className="text-[11px] font-bold text-[#536B8A] mb-1 flex items-center gap-1">
              <Phone className="w-3 h-3" />
              <span>Phone Number</span>
            </label>
            <input
              type="tel"
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              placeholder="Enter mobile number"
              className="w-full text-xs input-luxury-beige rounded-xl px-3 py-2"
            />
          </div>

          <div>
            <label className="text-[11px] font-bold text-[#1E7E34] mb-1 flex items-center gap-1">
              <WhatsAppIcon className="w-3 h-3 text-[#25D366]" />
              <span>WhatsApp Number</span>
            </label>
            <input
              type="tel"
              value={whatsappNumber}
              onChange={(e) => setWhatsappNumber(e.target.value)}
              placeholder="Defaults to phone if empty"
              className="w-full text-xs input-luxury-beige rounded-xl px-3 py-2"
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
              value={schemeName}
              onChange={(e) => setSchemeName(e.target.value)}
              className="w-full text-xs font-semibold select-luxury-slate rounded-xl px-3 py-2 cursor-pointer"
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
              value={schemeAmount}
              onChange={(e) => setSchemeAmount(e.target.value)}
              placeholder="e.g. 5000"
              className="w-full text-xs input-luxury-beige rounded-xl px-3 py-2 font-mono"
              required
            />
          </div>

          <div>
            <label className="text-[11px] font-bold text-[#536B8A] mb-1 flex items-center gap-1">
              <Calendar className="w-3 h-3 text-[#536B8A]" />
              <span>Next Due / Reminder Date</span>
            </label>
            <SchemeReminderDatePicker
              value={reminderDate}
              onChange={(val) => setReminderDate(val)}
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
          <div className="flex-1">
            <label className="text-[11px] font-bold text-[#536B8A] mb-1 block">
              Notes (Optional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional scheme notes..."
              className="w-full text-xs input-luxury-beige rounded-xl px-3 py-2"
            />
          </div>
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#0D9488] text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50 transition-colors shrink-0"
          >
            {isSubmitting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            <span>{isSubmitting ? 'Saving...' : 'Save Scheme (Sold)'}</span>
          </button>
        </div>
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
            No scheme entries yet. Add your first customer scheme above.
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
