import React, { useState } from 'react';
import {
  CalendarDays,
  Clock,
  CheckCircle2,
  XCircle,
  RefreshCw,
  AlertCircle,
  Calendar,
  MessageSquare,
} from 'lucide-react';
import { EmployeeLeaveRequest } from '../../../types';
import api from '../../../api/client';
import { useToast } from '../../../context/ToastContext';
import { LoadingSpinner } from '../../../components/shared/ui/LoadingSpinner';

interface EmployeeLeavesTabProps {
  leaves: EmployeeLeaveRequest[];
  isLoading: boolean;
  onRefresh: () => void;
}

export const EmployeeLeavesTab: React.FC<EmployeeLeavesTabProps> = ({
  leaves,
  isLoading,
  onRefresh,
}) => {
  const { success, error: toastError } = useToast();

  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [form, setForm] = useState({
    leave_duration_type: '' as '' | 'Full Day' | 'Half Day' | 'Hourly Leave',
    subject: '',
    from_date: new Date().toISOString().split('T')[0],
    to_date: new Date().toISOString().split('T')[0],
    from_time: '10:00',
    to_time: '14:00',
    message: '',
  });

  const formatTime12h = (raw: string) => {
    if (!raw) return '';
    const [hStr, mStr] = raw.split(':');
    const h = parseInt(hStr || '0', 10);
    const m = parseInt(mStr || '0', 10);
    if (isNaN(h) || isNaN(m)) return raw;
    const ampm = h >= 12 ? 'PM' : 'AM';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${ampm}`;
  };

  const formatIstTimestamp = (raw?: string) => {
    if (!raw) return '—';
    const iso = raw.endsWith('Z') || /[+-]\d{2}:\d{2}$/.test(raw) ? raw : `${raw}Z`;
    const d = new Date(iso);
    if (isNaN(d.getTime())) return raw.slice(0, 10);
    return (
      d.toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      }) + ' IST'
    );
  };

  // Current IST month quota calculation (1 leave available per month)
  const istNowParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
  }).format(new Date()); // "YYYY-MM"
  const currentIstMonthPrefix = istNowParts.slice(0, 7);

  let takenThisMonth = 0;
  let pendingThisMonth = 0;
  for (const lv of leaves) {
    const lvDateStr = (lv.from_date || '').slice(0, 7);
    if (lvDateStr !== currentIstMonthPrefix) continue;
    const st = (lv.status || 'PENDING').toUpperCase();
    const lt = (lv.leave_type || '').toLowerCase();
    const weight = lt.includes('half') ? 0.5 : lt.includes('hourly') ? 0.25 : Math.max(1, Number(lv.days_count || 1));
    if (st === 'APPROVED') {
      takenThisMonth += weight;
    } else if (st === 'PENDING') {
      pendingThisMonth += 1;
    }
  }
  takenThisMonth = Math.round(takenThisMonth * 100) / 100;
  const remainingThisMonth = Math.round(Math.max(0, 1 - takenThisMonth) * 100) / 100;

  const isPartialLeave = form.leave_duration_type === 'Half Day' || form.leave_duration_type === 'Hourly Leave';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.leave_duration_type) {
      toastError('Please select Leave Duration (Full Day, Half Day, or Hourly Leave) to proceed.');
      return;
    }
    if (!form.subject.trim()) {
      toastError('Please enter a subject or title for the leave request.');
      return;
    }
    if (!form.from_date) {
      toastError('Please select the leave date.');
      return;
    }
    if (form.leave_duration_type === 'Full Day') {
      if (!form.to_date) {
        toastError('Please select both From Date and To Date.');
        return;
      }
      if (form.from_date > form.to_date) {
        toastError('From date cannot be after to date.');
        return;
      }
    } else {
      if (!form.from_time || !form.to_time) {
        toastError(`Please select both From Time and To Time (IST) for ${form.leave_duration_type}.`);
        return;
      }
      if (form.from_time >= form.to_time) {
        toastError('End time must be after start time.');
        return;
      }
    }

    try {
      setIsSubmitting(true);
      const payload = {
        leave_type: form.leave_duration_type,
        leave_duration_type: form.leave_duration_type,
        subject: form.subject.trim(),
        from_date: form.from_date,
        to_date: isPartialLeave ? form.from_date : form.to_date,
        from_time: isPartialLeave ? form.from_time : undefined,
        to_time: isPartialLeave ? form.to_time : undefined,
        message: form.message.trim() || form.subject.trim(),
        reason: form.message.trim() || form.subject.trim(),
      };

      const res = await api.post('/api/v1/employee/leaves', payload);
      success(res.data.message || 'Leave request submitted to manager & HR successfully.');
      setForm({
        leave_duration_type: '',
        subject: '',
        from_date: new Date().toISOString().split('T')[0],
        to_date: new Date().toISOString().split('T')[0],
        from_time: '10:00',
        to_time: '14:00',
        message: '',
      });
      onRefresh();
    } catch (err: any) {
      const msg = err.response?.data?.detail || 'Failed to submit leave request.';
      toastError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="bg-black border border-[#27272A] text-white rounded-3xl p-5 sm:p-7 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="text-[10px] sm:text-xs font-bold px-3 py-1 rounded-full bg-[#78350F]/40 border border-[#F59E0B]/40 text-[#FDE68A] flex items-center gap-1.5">
              <CalendarDays className="w-3.5 h-3.5" />
              <span>Leave Application &amp; Tracking</span>
            </span>
          </div>
          <h3 className="text-xl sm:text-2xl font-black text-white tracking-tight">
            Leave Updates &amp; Requests
          </h3>
          <p className="text-xs text-[#D4D4D8] mt-0.5">
            Submit upcoming planned leaves. Your showroom manager and HR will be notified immediately for approval.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          className="p-2.5 rounded-xl bg-[#18181B] border border-[#27272A] hover:bg-[#27272A] text-[#D4D4D8] hover:text-white transition-colors self-start sm:self-auto cursor-pointer shadow-2xs"
          title="Refresh leave requests"
        >
          <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Monthly Leave Allowance Summary (1 Leave / Month, IST) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-[#E4DFD4] rounded-2xl p-4 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#8A8479]">Monthly Allowance</span>
          <p className="text-xl sm:text-2xl font-black text-[#1D1D1B] mt-1">1 <span className="text-xs font-bold text-[#8A8479]">Leave / mo</span></p>
        </div>
        <div className="bg-white border border-[#E4DFD4] rounded-2xl p-4 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#8A8479]">Taken This Month</span>
          <p className="text-xl sm:text-2xl font-black text-[#21845F] mt-1">{takenThisMonth} <span className="text-xs font-bold text-[#8A8479]">approved</span></p>
        </div>
        <div className="bg-white border border-[#E4DFD4] rounded-2xl p-4 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#8A8479]">Pending This Month</span>
          <p className="text-xl sm:text-2xl font-black text-[#D97706] mt-1">{pendingThisMonth} <span className="text-xs font-bold text-[#8A8479]">request(s)</span></p>
        </div>
        <div className="bg-white border border-[#E4DFD4] rounded-2xl p-4 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#8A8479]">Available This Month</span>
          <p className={`text-xl sm:text-2xl font-black mt-1 ${remainingThisMonth > 0 ? 'text-[#0F766E]' : 'text-[#DC2626]'}`}>
            {remainingThisMonth} <span className="text-xs font-bold text-[#8A8479]">remaining</span>
          </p>
        </div>
      </div>

      {/* 2-Column Responsive Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Form Column (5 Cols) */}
        <div className="lg:col-span-5 bg-white border border-[#E4DFD4] rounded-3xl p-5 sm:p-6 shadow-xs space-y-4">
          <div className="border-b border-[#EBE6DC] pb-3">
            <h4 className="text-sm font-black text-[#1D1D1B] uppercase tracking-wider">
              Submit Future Leave Update
            </h4>
            <p className="text-[11px] text-[#8A8479] mt-0.5">
              Fill in your leave dates, reason, and subject.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Required Leave Duration Dropdown */}
            <div>
              <label className="block text-[11px] font-bold text-[#6B6559] uppercase tracking-wider mb-1.5">
                Leave Duration Type *
              </label>
              <select
                required
                value={form.leave_duration_type}
                onChange={(e) =>
                  setForm({
                    ...form,
                    leave_duration_type: e.target.value as '' | 'Full Day' | 'Half Day' | 'Hourly Leave',
                    to_date: e.target.value === 'Full Day' ? form.to_date : form.from_date,
                  })
                }
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF8F3] border border-[#E4DFD4] text-xs font-bold text-[#1D1D1B] focus:outline-none focus:border-[#0F766E] focus:bg-white cursor-pointer"
              >
                <option value="">-- Select Leave Duration --</option>
                <option value="Full Day">Full Day</option>
                <option value="Half Day">Half Day</option>
                <option value="Hourly Leave">Hourly Leave</option>
              </select>
              {!form.leave_duration_type && (
                <p className="text-[10.5px] text-[#D97706] font-semibold mt-1">
                  Please select Full Day, Half Day, or Hourly Leave to proceed.
                </p>
              )}
            </div>

            {form.leave_duration_type && (
              <>
                {/* Subject */}
                <div>
                  <label className="block text-[11px] font-bold text-[#6B6559] uppercase tracking-wider mb-1.5">
                    Subject / Brief *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.subject}
                    onChange={(e) => setForm({ ...form, subject: e.target.value })}
                    placeholder="Enter leave subject"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF8F3] border border-[#E4DFD4] text-xs font-medium text-[#1D1D1B] focus:outline-none focus:border-[#D97706] focus:bg-white"
                  />
                </div>

                {/* Dates / IST Timings depending on Leave Duration */}
                {form.leave_duration_type === 'Full Day' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-[#6B6559] uppercase tracking-wider mb-1.5">
                        From Date *
                      </label>
                      <input
                        type="date"
                        required
                        value={form.from_date}
                        onChange={(e) => setForm({ ...form, from_date: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl bg-[#FAF8F3] border border-[#E4DFD4] text-xs font-bold text-[#1D1D1B] focus:outline-none focus:border-[#D97706] focus:bg-white cursor-pointer"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#6B6559] uppercase tracking-wider mb-1.5">
                        To Date *
                      </label>
                      <input
                        type="date"
                        required
                        value={form.to_date}
                        min={form.from_date}
                        onChange={(e) => setForm({ ...form, to_date: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl bg-[#FAF8F3] border border-[#E4DFD4] text-xs font-bold text-[#1D1D1B] focus:outline-none focus:border-[#D97706] focus:bg-white cursor-pointer"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3 p-3.5 rounded-2xl bg-[#FAF8F3] border border-[#E4DFD4]">
                    <div>
                      <label className="block text-[11px] font-bold text-[#6B6559] uppercase tracking-wider mb-1.5">
                        Leave Date (1 Day) *
                      </label>
                      <input
                        type="date"
                        required
                        value={form.from_date}
                        onChange={(e) =>
                          setForm({ ...form, from_date: e.target.value, to_date: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-xl bg-white border border-[#E4DFD4] text-xs font-bold text-[#1D1D1B] focus:outline-none focus:border-[#0F766E] cursor-pointer"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-[#6B6559] uppercase tracking-wider mb-1.5">
                          From Time (IST) *
                        </label>
                        <input
                          type="time"
                          required
                          value={form.from_time}
                          onChange={(e) => setForm({ ...form, from_time: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl bg-white border border-[#E4DFD4] text-xs font-bold text-[#1D1D1B] focus:outline-none focus:border-[#0F766E]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-[#6B6559] uppercase tracking-wider mb-1.5">
                          To Time (IST) *
                        </label>
                        <input
                          type="time"
                          required
                          value={form.to_time}
                          onChange={(e) => setForm({ ...form, to_time: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl bg-white border border-[#E4DFD4] text-xs font-bold text-[#1D1D1B] focus:outline-none focus:border-[#0F766E]"
                        />
                      </div>
                    </div>
                    <p className="text-[11px] font-bold text-[#0F766E]">
                      Selected IST Timing: {formatTime12h(form.from_time)} – {formatTime12h(form.to_time)} IST
                    </p>
                  </div>
                )}

                {/* Message / Reason */}
                <div>
                  <label className="block text-[11px] font-bold text-[#6B6559] uppercase tracking-wider mb-1.5">
                    Message / Reason *
                  </label>
                  <textarea
                    required
                    rows={3}
                    value={form.message}
                    onChange={(e) => setForm({ ...form, message: e.target.value })}
                    placeholder="Describe the reason for leave and handoff details..."
                    className="w-full p-3 rounded-xl bg-[#FAF8F3] border border-[#E4DFD4] text-xs font-medium text-[#1D1D1B] focus:outline-none focus:border-[#D97706] focus:bg-white resize-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-3 px-4 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-extrabold shadow-sm transition-all cursor-pointer flex items-center justify-center gap-2 active:scale-[0.99] disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <CalendarDays className="w-4 h-4" />
                  )}
                  <span>Submit Leave Request</span>
                </button>
              </>
            )}
          </form>
        </div>

        {/* Right Column: History & Status (7 cols) */}
        <div className="lg:col-span-7 space-y-3">
          <div className="flex items-center justify-between border-b border-[#E6E1D6] pb-2">
            <h4 className="text-sm font-black text-[#1D1D1B] uppercase tracking-wider">
              My Leave History
            </h4>
            <span className="text-xs text-[#8A8479]">
              {leaves.length} {leaves.length === 1 ? 'Record' : 'Records'}
            </span>
          </div>

          {isLoading ? (
            <div className="py-12 flex justify-center bg-white rounded-3xl border border-[#E4DFD4]">
              <LoadingSpinner message="Loading leave history..." />
            </div>
          ) : leaves.length === 0 ? (
            <div className="bg-white border border-[#E4DFD4] rounded-3xl p-10 text-center space-y-2">
              <CalendarDays className="w-8 h-8 text-[#8A8479] mx-auto" />
              <p className="text-xs font-bold text-[#1D1D1B]">No Leave Requests Yet</p>
              <p className="text-[11px] text-[#8A8479]">
                Submit a leave application when you plan to take time off.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {leaves.map((leave) => {
                const isPending = leave.status === 'PENDING';
                const isApproved = leave.status === 'APPROVED';
                const isRejected = leave.status === 'REJECTED';

                return (
                  <div
                    key={leave.id}
                    className="bg-white border border-[#E4DFD4] rounded-2xl p-4 shadow-xs space-y-2.5 hover:border-[#D97706]/40 transition-all"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          {leave.leave_type && (
                            <span className="px-2 py-0.5 rounded-md bg-[#F0FDFA] border border-[#99F6E4] text-[#0F766E] text-[10px] font-bold">
                              {leave.leave_type}
                            </span>
                          )}
                          <span className="text-[11px] font-mono text-[#8A8479]">
                            {leave.from_date} {leave.to_date && leave.to_date !== leave.from_date ? `to ${leave.to_date}` : ''} ({leave.days_count} {leave.days_count === 1 ? 'day' : 'days'})
                          </span>
                        </div>
                        <h5 className="text-xs font-extrabold text-[#1D1D1B] mt-1 truncate">
                          {leave.subject || 'Leave Application'}
                        </h5>
                      </div>

                      {/* Status Badge */}
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black shrink-0 ${
                          isPending
                            ? 'bg-[#FEF3C7] text-[#D97706] border border-[#FDE68A]'
                            : isApproved
                            ? 'bg-[#E8F4EE] text-[#21845F] border border-[#C5E3D5]'
                            : 'bg-[#FEE2E2] text-[#DC2626] border border-[#FCA5A5]'
                        }`}
                      >
                        {isPending && <Clock className="w-3 h-3" />}
                        {isApproved && <CheckCircle2 className="w-3 h-3" />}
                        {isRejected && <XCircle className="w-3 h-3" />}
                        <span>
                          {isPending
                            ? 'PENDING'
                            : isApproved
                            ? (leave.reviewed_by_name?.toUpperCase().includes('HR')
                                ? 'HR APPROVED'
                                : leave.reviewed_by_name
                                ? `APPROVED BY ${leave.reviewed_by_name.toUpperCase()}`
                                : 'APPROVED')
                            : (leave.reviewed_by_name?.toUpperCase().includes('HR')
                                ? 'HR REJECTED'
                                : leave.reviewed_by_name
                                ? `REJECTED BY ${leave.reviewed_by_name.toUpperCase()}`
                                : 'REJECTED')}
                        </span>
                      </span>
                    </div>

                    {leave.message && (
                      <p className="text-xs text-[#5E5A52] bg-[#FAF8F3] p-2.5 rounded-xl border border-[#EBE6DC] leading-relaxed">
                        {leave.message}
                      </p>
                    )}

                    {leave.rejection_reason && (
                      <div className="text-[11px] p-2 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B]">
                        <span className="font-bold">Review Remark: </span>
                        {leave.rejection_reason}
                      </div>
                    )}

                    <div className="text-[10px] text-[#8A8479] flex flex-wrap items-center justify-between gap-1 border-t border-[#F0ECE1] pt-2">
                      <span>Submitted: {(leave as any).created_at_ist || formatIstTimestamp(leave.created_at)}</span>
                      {leave.reviewed_by_name && (
                        <span className={`font-bold ${isRejected ? 'text-[#DC2626]' : 'text-[#21845F]'}`}>
                          {leave.reviewed_by_name.toUpperCase().includes('HR')
                            ? (isRejected ? '✕ Rejected by HR' : '✓ HR Approved')
                            : (isRejected
                                ? `✕ Rejected by Manager: ${leave.reviewed_by_name}`
                                : `✓ Approved by Manager: ${leave.reviewed_by_name}`)}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
