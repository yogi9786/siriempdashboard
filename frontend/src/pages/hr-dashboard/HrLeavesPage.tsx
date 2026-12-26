import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  CalendarDays,
  CheckCircle2,
  XCircle,
  Clock,
  User,
  Building2,
  Calendar,
  RefreshCw,
  Search,
  MessageSquare,
  MapPin,
  Filter,
} from 'lucide-react';
import api from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { EmployeeLeaveRequest } from '../../types';
import { ConfirmDialog } from '../../components/shared/ui/ConfirmDialog';

export const HrLeavesPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const { success, error: toastError } = useToast();

  const [leaves, setLeaves] = useState<EmployeeLeaveRequest[]>([]);
  const [assignees, setAssignees] = useState<Array<{ role: string; user_id: number | null; name: string; label: string }>>([]);
  const [pendingAssign, setPendingAssign] = useState<{
    leaveId: number;
    value: string;
    targetLabel: string;
    employeeName: string;
  } | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [branchFilter, setBranchFilter] = useState<string>(
    searchParams.get('branch')?.toUpperCase() || 'ALL'
  );
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [dateFilter, setDateFilter] = useState<string>('all');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [search, setSearch] = useState<string>('');

  useEffect(() => {
    const b = searchParams.get('branch')?.toUpperCase();
    if (b) {
      setBranchFilter(b);
    }
  }, [searchParams]);

  // Reject Modal
  const [rejectTarget, setRejectTarget] = useState<EmployeeLeaveRequest | null>(null);
  const [rejectReason, setRejectReason] = useState<string>('');
  const [approveTarget, setApproveTarget] = useState<EmployeeLeaveRequest | null>(null);
  const [approveNote, setApproveNote] = useState<string>('');
  const [showFilters, setShowFilters] = useState<boolean>(false);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);

  const fetchLeaves = async () => {
    try {
      setIsLoading(true);
      const params: Record<string, any> = {};
      if (dateFilter && dateFilter !== 'all' && dateFilter !== 'custom') {
        params.date_filter = dateFilter;
      }
      if (fromDate) params.from_date = fromDate;
      if (toDate) params.to_date = toDate;

      const [res, assigneesRes] = await Promise.all([
        api.get('/api/v1/hr/leaves', { params }),
        api.get('/api/v1/hr/leaves/assignees'),
      ]);
      setLeaves(res.data || []);
      setAssignees(assigneesRes.data || []);
    } catch (err: any) {
      console.error('Failed to load leaves for HR:', err);
      toastError('Could not load leave requests.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchLeaves();
  }, [dateFilter, fromDate, toDate]);

  useEffect(() => {
    let lastRefresh = Date.now();
    const onReturn = () => {
      if (document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - lastRefresh < 5000) return;
      lastRefresh = now;
      fetchLeaves();
    };
    window.addEventListener('focus', onReturn);
    document.addEventListener('visibilitychange', onReturn);
    return () => {
      window.removeEventListener('focus', onReturn);
      document.removeEventListener('visibilitychange', onReturn);
    };
  }, [dateFilter, fromDate, toDate]);

  const handleApproveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!approveTarget) return;
    try {
      setIsProcessing(true);
      await api.post(`/api/v1/hr/leaves/${approveTarget.id}/review`, {
        status: 'APPROVED',
        notes: approveNote.trim(),
      });
      success(`Leave request for ${approveTarget.employee_name} approved.`);
      setApproveTarget(null);
      setApproveNote('');
      window.dispatchEvent(new CustomEvent('hr-stats-updated'));
      fetchLeaves();
    } catch (err: any) {
      toastError(err?.response?.data?.detail || 'Failed to approve leave request.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleAssignLeave = async (leaveId: number, value: string) => {
    if (!value) return;
    const [target_role, uidStr] = value.split('::');
    const target_user_id = uidStr && uidStr !== 'null' ? parseInt(uidStr, 10) : null;
    try {
      setIsProcessing(true);
      const res = await api.post(`/api/v1/hr/leaves/${leaveId}/assign`, {
        target_role,
        target_user_id,
      });
      success(res.data?.message || 'Leave request assigned.');
      window.dispatchEvent(new CustomEvent('hr-stats-updated'));
      fetchLeaves();
    } catch (err: any) {
      toastError(err?.response?.data?.detail || 'Failed to assign leave request.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleRejectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    try {
      setIsProcessing(true);
      await api.post(`/api/v1/hr/leaves/${rejectTarget.id}/review`, {
        status: 'REJECTED',
        rejection_reason: rejectReason.trim() || 'Declined by HR',
      });
      success(`Leave request for ${rejectTarget.employee_name} rejected.`);
      setRejectTarget(null);
      setRejectReason('');
      window.dispatchEvent(new CustomEvent('hr-stats-updated'));
      fetchLeaves();
    } catch (err: any) {
      toastError('Failed to reject leave request.');
    } finally {
      setIsProcessing(false);
    }
  };

  const filteredLeaves = leaves.filter((req) => {
    if (branchFilter !== 'ALL' && (req.branch_code || '').toUpperCase() !== branchFilter.toUpperCase()) {
      return false;
    }
    if (statusFilter !== 'ALL' && req.status !== statusFilter) {
      return false;
    }
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      req.employee_name?.toLowerCase().includes(q) ||
      req.employee_code?.toLowerCase().includes(q) ||
      req.subject?.toLowerCase().includes(q) ||
      req.message?.toLowerCase().includes(q)
    );
  });

  return (
    <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-10 py-4 sm:py-6 lg:py-8 space-y-5 sm:space-y-6">
      {/* Top Banner */}
      <div className="bg-white border border-[#E4DFD4] rounded-2xl sm:rounded-3xl p-4 sm:p-6 lg:p-8 shadow-[0_4px_18px_rgba(40,35,25,0.045)] flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1.5">
            <span className="text-xs font-bold px-3 py-1 rounded-full bg-[#FEF3C7] border border-[#FDE68A] text-[#D97706] flex items-center gap-1.5 whitespace-nowrap">
              <CalendarDays className="w-3.5 h-3.5" />
              <span>Leave Administration</span>
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl lg:text-3xl font-black text-[#1D1D1B] tracking-tight">
            Employee Leave Approvals
          </h1>
          <p className="text-xs sm:text-sm text-[#5E5A52] font-medium mt-1">
            Review, approve, or reject employee leave applications submitted by showroom staff.
          </p>
        </div>

        <button
          onClick={fetchLeaves}
          className="p-2 sm:p-2.5 rounded-xl bg-white border border-[#E4DFD4] hover:bg-[#FAF8F3] text-[#536B8A] transition-colors self-start md:self-auto cursor-pointer shrink-0"
          title="Refresh Leaves"
        >
          <RefreshCw className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${isLoading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Minimized Filters Toggle + Collapsible Filter Panel */}
      <div className="bg-white border border-[#E4DFD4] rounded-2xl p-3 sm:p-4 shadow-2xs space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#FAF8F3] hover:bg-[#F2EDE4] border border-[#E4DFD4] text-xs font-extrabold text-[#1D1D1B] cursor-pointer transition-colors"
          >
            <Filter className="w-3.5 h-3.5 text-[#D97706]" />
            <span>{showFilters ? 'Hide Filters' : 'Filters'}</span>
            {(branchFilter !== 'ALL' || statusFilter !== 'ALL' || dateFilter !== 'all') && (
              <span className="px-1.5 py-0.5 rounded-full bg-[#18181B] text-white text-[10px]">
                {[branchFilter !== 'ALL', statusFilter !== 'ALL', dateFilter !== 'all'].filter(Boolean).length}
              </span>
            )}
          </button>
          <span className="text-[11px] font-semibold text-[#6B6559]">
            {branchFilter === 'ALL' ? 'All Showrooms' : branchFilter} • {statusFilter} • {dateFilter === 'all' ? 'All Time' : dateFilter}
          </span>
        </div>

        {showFilters && (
        <div className="pt-2 border-t border-[#F0ECE1] space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Branch filter */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 scrollbar-none flex-nowrap w-full sm:w-auto">
            <span className="text-[11px] font-bold text-[#8A8479] uppercase tracking-wider px-1 shrink-0 whitespace-nowrap">
              Branch:
            </span>
            <button
              onClick={() => setBranchFilter('ALL')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                branchFilter === 'ALL'
                  ? 'bg-[#18181B] text-white shadow-2xs'
                  : 'bg-[#FAF8F3] hover:bg-[#F2EDE4] text-[#5E5A52] border border-[#E4DFD4]'
              }`}
            >
              All Showrooms
            </button>
            <button
              onClick={() => setBranchFilter('YELAHANKA')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${
                branchFilter === 'YELAHANKA'
                  ? 'bg-[#D97706] text-white shadow-2xs'
                  : 'bg-[#FEF3C7] hover:bg-[#FDE68A] text-[#92400E] border border-[#FDE68A]'
              }`}
            >
              <MapPin className="w-3 h-3" />
              <span>Yelahanka</span>
            </button>
            <button
              onClick={() => setBranchFilter('KOLAR')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${
                branchFilter === 'KOLAR'
                  ? 'bg-[#0284C7] text-white shadow-2xs'
                  : 'bg-[#E0F2FE] hover:bg-[#BAE6FD] text-[#0369A1] border border-[#BAE6FD]'
              }`}
            >
              <MapPin className="w-3 h-3" />
              <span>Kolar</span>
            </button>
            <button
              onClick={() => setBranchFilter('UDUPI')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${
                branchFilter === 'UDUPI'
                  ? 'bg-[#059669] text-white shadow-2xs'
                  : 'bg-[#D1FAE5] hover:bg-[#A7F3D0] text-[#065F46] border border-[#A7F3D0]'
              }`}
            >
              <MapPin className="w-3 h-3" />
              <span>Udupi</span>
            </button>
          </div>

          {/* Status filter */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 scrollbar-none flex-nowrap w-full sm:w-auto">
            <span className="text-[11px] font-bold text-[#8A8479] uppercase tracking-wider px-1 shrink-0 whitespace-nowrap">
              Status:
            </span>
            {['ALL', 'PENDING', 'APPROVED', 'REJECTED'].map((st) => {
              const count =
                st === 'ALL'
                  ? leaves.length
                  : leaves.filter((r) => (r.status || '').toUpperCase() === st).length;
              return (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    statusFilter === st
                      ? 'bg-[#21845F] text-white shadow-2xs'
                      : 'bg-[#FAF8F3] hover:bg-[#F2EDE4] text-[#5E5A52] border border-[#E4DFD4]'
                  }`}
                >
                  {st === 'ALL' ? `All (${count})` : `${st} (${count})`}
                </button>
              );
            })}
          </div>
        </div>

        {/* Date Filter Row */}
        <div className="pt-2 border-t border-[#F0ECE1] flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0 scrollbar-none flex-nowrap w-full md:w-auto">
            <span className="text-[11px] font-bold text-[#8A8479] uppercase tracking-wider px-1 shrink-0 whitespace-nowrap flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-[#8A8479]" />
              <span>Period:</span>
            </span>
            {[
              { id: 'all', label: 'All Time' },
              { id: 'today', label: 'Today' },
              { id: 'yesterday', label: 'Yesterday' },
              { id: 'this_week', label: 'This Week' },
              { id: 'this_month', label: 'This Month' },
              { id: 'last_month', label: 'Last Month' },
              { id: 'custom', label: 'Custom' },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setDateFilter(p.id)}
                className={`px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                  dateFilter === p.id
                    ? 'bg-[#18181B] text-white shadow-2xs'
                    : 'bg-[#FAF8F3] hover:bg-[#F2EDE4] text-[#5E5A52] border border-[#E4DFD4]'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {/* Custom Date Pickers */}
          {dateFilter === 'custom' && (
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1">
                <span className="text-[10px] uppercase font-bold text-[#8A8479]">From:</span>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="px-2.5 py-1 text-xs font-mono font-bold bg-[#FAF8F3] border border-[#E4DFD4] rounded-lg text-[#1D1D1B] focus:outline-none focus:border-[#21845F]"
                />
              </div>
              <div className="flex items-center gap-1">
                <span className="text-[10px] uppercase font-bold text-[#8A8479]">To:</span>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="px-2.5 py-1 text-xs font-mono font-bold bg-[#FAF8F3] border border-[#E4DFD4] rounded-lg text-[#1D1D1B] focus:outline-none focus:border-[#21845F]"
                />
              </div>
              {(fromDate || toDate) && (
                <button
                  type="button"
                  onClick={() => {
                    setFromDate('');
                    setToDate('');
                  }}
                  className="text-[11px] font-bold text-red-600 hover:underline px-1 cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>
          )}
        </div>
        </div>
        )}

        {/* Search */}
        <div className="pt-2 border-t border-[#F0ECE1]">
          <div className="relative w-full sm:w-80">
            <Search className="w-3.5 h-3.5 text-[#8A8479] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search staff, subject, reason..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#FAF8F3] border border-[#E4DFD4] rounded-xl focus:outline-none focus:border-[#21845F] focus:bg-white"
            />
          </div>
        </div>
      </div>

      {/* Leaves Cards / Table */}
      <div className="bg-white border border-[#E4DFD4] rounded-3xl overflow-hidden shadow-[0_4px_18px_rgba(40,35,25,0.045)]">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#FAF8F3] border-b border-[#EBE6DC] text-[#6B6559] uppercase font-bold text-[10px] tracking-wider">
                <th className="px-5 py-3.5">Employee</th>
                <th className="px-5 py-3.5">Branch</th>
                <th className="px-5 py-3.5">Leave Type & Subject</th>
                <th className="px-5 py-3.5">Dates & Duration</th>
                <th className="px-5 py-3.5">Reason / Message</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0ECE1]">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center text-[#8A8479]">
                    <RefreshCw className="w-5 h-5 animate-spin mx-auto text-[#D97706]" />
                    <span className="block mt-2 font-semibold">Loading leave requests...</span>
                  </td>
                </tr>
              ) : filteredLeaves.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center text-[#8A8479]">
                    <p className="font-bold text-sm text-[#1D1D1B]">No leave requests found.</p>
                    <p className="text-xs mt-1">Leave applications submitted by employees will appear here.</p>
                  </td>
                </tr>
              ) : (
                filteredLeaves.map((req) => {
                  const isPending = req.status === 'PENDING';
                  const isApproved = req.status === 'APPROVED';
                  const isRejected = req.status === 'REJECTED';

                  return (
                    <tr key={req.id} className="hover:bg-[#FAF9F5] transition-colors">
                      {/* Employee */}
                      <td className="px-5 py-3.5">
                        <div className="font-extrabold text-[#1D1D1B] text-sm">{req.employee_name}</div>
                        <div className="text-[10.5px] font-mono text-[#536B8A]">{req.employee_code}</div>
                        <div className="text-[10px] text-[#8A8479]">{req.employee_designation || 'Staff'}</div>
                      </td>

                      {/* Branch */}
                      <td className="px-5 py-3.5">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#FAF8F3] border border-[#E4DFD4] text-[#536B8A]">
                          {req.branch_name || 'Showroom'}
                        </span>
                      </td>

                      {/* Subject & Type */}
                      <td className="px-5 py-3.5">
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#EFF6FF] border border-[#BFDBFE] text-[#1D4ED8]">
                          {req.leave_type}
                        </span>
                        <div className="font-bold text-[#1D1D1B] mt-1 text-xs">{req.subject}</div>
                      </td>

                      {/* Duration */}
                      <td className="px-5 py-3.5 font-mono text-xs">
                        <div className="font-bold text-[#1D1D1B]">
                          {req.from_date} {req.to_date && req.to_date !== req.from_date ? `to ${req.to_date}` : ''}
                        </div>
                        <span className="text-[11px] text-[#21845F] font-bold">
                          {req.days_count} {req.days_count === 1 ? 'Day' : 'Days'}
                        </span>
                      </td>

                      {/* Message */}
                      <td className="px-5 py-3.5 max-w-xs">
                        <p className="text-xs text-[#5E5A52] line-clamp-2" title={req.message}>
                          {req.message}
                        </p>
                        {req.rejection_reason && (
                          <p className="text-[10px] text-[#DC2626] font-medium mt-1">
                            Declined: {req.rejection_reason}
                          </p>
                        )}
                        {req.reviewed_by_name && (
                          <span className="text-[10px] text-[#8A8479] block mt-0.5">
                            Reviewed by: {req.reviewed_by_name}
                          </span>
                        )}
                      </td>

                      {/* Status */}
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold whitespace-nowrap ${
                            isApproved
                              ? 'bg-[#E8F4EE] text-[#21845F] border border-[#C5E3D5]'
                              : isPending
                              ? 'bg-[#FEFCE8] text-[#854D0E] border border-[#FEF08A]'
                              : 'bg-[#FEE2E2] text-[#DC2626] border border-[#FECACA]'
                          }`}
                        >
                          {isApproved ? (
                            <CheckCircle2 className="w-3 h-3 text-[#21845F]" />
                          ) : isPending ? (
                            <Clock className="w-3 h-3 text-[#854D0E]" />
                          ) : (
                            <XCircle className="w-3 h-3 text-[#DC2626]" />
                          )}
                          <span>{req.status}</span>
                        </span>
                        {(req as any).assigned_to_name && (
                          <div className="mt-1 text-[10px] font-bold text-[#7E22CE] space-y-0.5">
                            <div>Assigned to: {(req as any).assigned_to_name}</div>
                            {(req as any).assigned_by_name && (
                              <div className="text-[9.5px] font-semibold text-[#5E5A52]">
                                By: {(req as any).assigned_by_name}
                              </div>
                            )}
                            {Array.isArray((req as any).assignment_history) && (req as any).assignment_history.length > 0 && (
                              <div className="mt-1 pt-1 border-t border-[#D8B4FE]/60 space-y-0.5 text-[9px] font-medium text-[#6B21A8]">
                                {(req as any).assignment_history.map((h: any, idx: number) => (
                                  <div key={idx}>
                                    {idx + 1}. {h.from} → {h.to}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        {isPending ? (
                          (req as any).can_review !== false ? (
                            <div className="flex items-center justify-end gap-1.5 flex-wrap">
                              <button
                                onClick={() => {
                                  setApproveTarget(req);
                                  setApproveNote('');
                                }}
                                disabled={isProcessing}
                                className="px-2.5 py-1 rounded-lg bg-[#21845F] hover:bg-[#1A6B4C] text-white text-[11px] font-bold transition-colors cursor-pointer shadow-2xs"
                              >
                                Approve
                              </button>
                              <button
                                onClick={() => setRejectTarget(req)}
                                disabled={isProcessing}
                                className="px-2.5 py-1 rounded-lg bg-white border border-[#FECACA] hover:bg-[#FEE2E2] text-[#DC2626] text-[11px] font-bold transition-colors cursor-pointer shadow-2xs"
                              >
                                Reject
                              </button>
                              <select
                                defaultValue=""
                                disabled={isProcessing}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  const targetLabel = e.target.options[e.target.selectedIndex]?.text || val;
                                  e.target.value = '';
                                  if (!val) return;
                                  setPendingAssign({
                                    leaveId: req.id,
                                    value: val,
                                    targetLabel,
                                    employeeName: req.employee_name || 'Employee',
                                  });
                                }}
                                className="px-2 py-1 rounded-lg bg-[#FAF8F3] border border-[#D8B4FE] text-[#7E22CE] text-[11px] font-bold cursor-pointer"
                              >
                                <option value="">Assign...</option>
                                {assignees
                                  .filter(
                                    (a) =>
                                      a.role !== 'HR' &&
                                      (a.role !== 'MANAGER' || (a as any).branch_id === req.branch_id)
                                  )
                                  .map((a) => (
                                    <option key={`${a.role}-${a.user_id ?? 'none'}`} value={`${a.role}::${a.user_id ?? 'null'}`}>
                                      {a.label}
                                    </option>
                                  ))}
                              </select>
                            </div>
                          ) : (
                            <div className="text-[11px] font-bold text-[#7E22CE] text-right">
                              <div>Assigned to: {(req as any).assigned_to_name}</div>
                              {(req as any).assigned_by_name && (
                                <div className="text-[10px] font-semibold text-[#5E5A52]">
                                  Assigned by: {(req as any).assigned_by_name}
                                </div>
                              )}
                            </div>
                          )
                        ) : (
                          <span className="text-[11px] text-[#8A8479] italic">Processed</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Approve Modal with Note */}
      {approveTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-[#1D1D1B]">Approve Leave Request</h3>
                <p className="text-xs text-[#6B6559]">For {approveTarget.employee_name}</p>
              </div>
            </div>

            <form onSubmit={handleApproveSubmit} className="space-y-4">
              <div>
                <label className="block text-[11px] font-bold text-[#6B6559] uppercase tracking-wider mb-1">
                  Approval Note (Optional)
                </label>
                <textarea
                  rows={3}
                  value={approveNote}
                  onChange={(e) => setApproveNote(e.target.value)}
                  placeholder="Add an approval note for the employee..."
                  className="w-full p-3 rounded-xl bg-[#FAF8F3] border border-[#E4DFD4] text-xs focus:outline-none focus:border-emerald-600 focus:bg-white"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setApproveTarget(null);
                    setApproveNote('');
                  }}
                  className="px-4 py-2 rounded-xl bg-white border border-[#E4DFD4] text-xs font-bold text-[#5E5A52] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isProcessing}
                  className="px-4 py-2 rounded-xl bg-[#21845F] hover:bg-[#196B4C] text-white text-xs font-extrabold shadow-sm cursor-pointer"
                >
                  {isProcessing ? 'Approving...' : 'Confirm Approval'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reject Modal */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-red-100 text-red-600 flex items-center justify-center">
                <XCircle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-[#1D1D1B]">Reject Leave Request</h3>
                <p className="text-xs text-[#6B6559]">For {rejectTarget.employee_name}</p>
              </div>
            </div>

            <form onSubmit={handleRejectSubmit} className="space-y-4">
              <div>
                <label className="block text-[11px] font-bold text-[#6B6559] uppercase tracking-wider mb-1">
                  Reason for Rejection *
                </label>
                <textarea
                  required
                  rows={3}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Enter reason for rejection..."
                  className="w-full p-3 rounded-xl bg-[#FAF8F3] border border-[#E4DFD4] text-xs focus:outline-none focus:border-red-500 focus:bg-white"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setRejectTarget(null)}
                  className="px-4 py-2 rounded-xl bg-white border border-[#E4DFD4] text-xs font-bold text-[#5E5A52]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isProcessing}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold shadow-sm"
                >
                  Confirm Rejection
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <ConfirmDialog
        isOpen={Boolean(pendingAssign)}
        title="Confirm Leave Assignment"
        message={
          pendingAssign
            ? `Are you sure you want to assign ${pendingAssign.employeeName}'s leave request to ${pendingAssign.targetLabel}? Once assigned, only they can approve, reject, or reassign it.`
            : ''
        }
        confirmText="Yes, Assign"
        variant="primary"
        isLoading={isProcessing}
        onConfirm={async () => {
          if (!pendingAssign) return;
          const target = pendingAssign;
          setPendingAssign(null);
          await handleAssignLeave(target.leaveId, target.value);
        }}
        onClose={() => setPendingAssign(null)}
      />
    </div>
  );
};

