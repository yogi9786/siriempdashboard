import React, { useEffect, useState } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  XCircle,
  Clock,
  RefreshCw,
  Search,
  UserCheck,
} from 'lucide-react';
import api from '../../../api/client';
import { useToast } from '../../../context/ToastContext';
import { ConfirmDialog } from '../../../components/shared/ui/ConfirmDialog';

interface LeaveAssignee {
  role: string;
  user_id: number | null;
  name: string;
  label: string;
}

interface AdminLeaveItem {
  id: number;
  branch_id: number;
  branch_name: string;
  branch_code: string;
  employee_id: number;
  employee_name: string;
  employee_code: string;
  employee_designation?: string;
  leave_type: string;
  subject: string;
  message: string;
  from_date: string;
  to_date: string;
  days_count: number;
  status: string;
  reviewed_by_name?: string;
  rejection_reason?: string;
  assigned_to_role?: string | null;
  assigned_to_user_id?: number | null;
  assigned_to_name?: string | null;
  assigned_by_name?: string | null;
  can_review?: boolean;
  created_at?: string;
}

export const AdminLeavesPage: React.FC = () => {
  const { success, error: toastError } = useToast();

  const [leaves, setLeaves] = useState<AdminLeaveItem[]>([]);
  const [assignees, setAssignees] = useState<LeaveAssignee[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [assignedFilter, setAssignedFilter] = useState<string>('all');
  const [search, setSearch] = useState<string>('');

  const [rejectTarget, setRejectTarget] = useState<AdminLeaveItem | null>(null);
  const [approveTarget, setApproveTarget] = useState<AdminLeaveItem | null>(null);
  const [approveNote, setApproveNote] = useState('');
  const [rejectReason, setRejectReason] = useState<string>('');
  const [pendingAssign, setPendingAssign] = useState<{
    leaveId: number;
    value: string;
    targetLabel: string;
    employeeName: string;
  } | null>(null);

  const fetchLeaves = async () => {
    try {
      setIsLoading(true);
      const [leavesRes, assigneesRes] = await Promise.all([
        api.get('/api/v1/admin/leaves', { params: { assigned_filter: assignedFilter } }),
        api.get('/api/v1/admin/leaves/assignees'),
      ]);
      setLeaves(leavesRes.data || []);
      setAssignees(assigneesRes.data || []);
    } catch (err) {
      console.error('Failed to load admin leaves:', err);
      toastError('Could not load leave requests.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchLeaves();
  }, [assignedFilter]);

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
  }, [assignedFilter]);

  const handleApproveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!approveTarget) return;
    try {
      setIsProcessing(true);
      await api.post(`/api/v1/admin/leaves/${approveTarget.id}/review`, {
        status: 'APPROVED',
        notes: approveNote.trim(),
      });
      success(`Leave request for ${approveTarget.employee_name} approved.`);
      window.dispatchEvent(new Event('admin-notifications-refresh'));
      setApproveTarget(null);
      setApproveNote('');
      fetchLeaves();
    } catch (err: any) {
      toastError(err?.response?.data?.detail || 'Failed to approve leave request.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleRejectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    try {
      setIsProcessing(true);
      await api.post(`/api/v1/admin/leaves/${rejectTarget.id}/review`, {
        status: 'REJECTED',
        rejection_reason: rejectReason.trim() || 'Declined by Admin',
      });
      success(`Leave request for ${rejectTarget.employee_name} rejected.`);
      window.dispatchEvent(new Event('admin-notifications-refresh'));
      setRejectTarget(null);
      setRejectReason('');
      fetchLeaves();
    } catch (err: any) {
      toastError(err?.response?.data?.detail || 'Failed to reject leave request.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleAssign = async (leaveId: number, value: string) => {
    if (!value) return;
    const [target_role, uidStr] = value.split('::');
    const target_user_id = uidStr && uidStr !== 'null' ? parseInt(uidStr, 10) : null;
    try {
      setIsProcessing(true);
      const res = await api.post(`/api/v1/admin/leaves/${leaveId}/assign`, {
        target_role,
        target_user_id,
      });
      success(res.data?.message || 'Leave request assigned.');
      fetchLeaves();
    } catch (err: any) {
      toastError(err?.response?.data?.detail || 'Failed to assign leave request.');
    } finally {
      setIsProcessing(false);
    }
  };

  const filtered = leaves.filter((req) => {
    if (statusFilter !== 'ALL' && req.status !== statusFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      req.employee_name?.toLowerCase().includes(q) ||
      req.employee_code?.toLowerCase().includes(q) ||
      req.branch_name?.toLowerCase().includes(q) ||
      req.subject?.toLowerCase().includes(q) ||
      req.message?.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6 pb-16">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#EBE6DC] pb-5">
        <div>
          <span className="text-xs font-bold text-[#7E22CE] bg-[#F3E8FF] px-2.5 py-1 rounded-full border border-[#D8B4FE]">
            Leave Approvals & Assignment
          </span>
          <h1 className="text-2xl font-extrabold text-[#1D1D1B] tracking-tight mt-1">
            Employee Leave Requests
          </h1>
          <p className="text-xs text-[#8A8479] font-medium mt-0.5">
            Review leave requests assigned to Admin or assign pending requests to a specific Manager, HR, or Admin.
          </p>
        </div>
        <button
          onClick={fetchLeaves}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-[#E4DFD4] text-xs font-bold text-[#1D1D1B] hover:bg-[#FAF8F3] cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white border border-[#E4DFD4] rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          {[
            { id: 'all', label: 'All Leaves' },
            { id: 'assigned_to_admin', label: 'Assigned to Admin' },
          ].map((f) => (
            <button
              key={f.id}
              onClick={() => setAssignedFilter(f.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                assignedFilter === f.id
                  ? 'bg-[#7E22CE] text-white'
                  : 'bg-[#FAF8F3] text-[#5E5A52] border border-[#E4DFD4]'
              }`}
            >
              {f.label}
            </button>
          ))}

          {(['ALL', 'PENDING', 'APPROVED', 'REJECTED'] as const).map((s) => {
            const count =
              s === 'ALL'
                ? leaves.length
                : leaves.filter((r) => (r.status || '').toUpperCase() === s).length;
            return (
              <button
                key={s}
                onClick={() => setStatusFilter(s)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                  statusFilter === s
                    ? 'bg-[#1D1D1B] text-white'
                    : 'bg-[#FAF8F3] text-[#5E5A52] border border-[#E4DFD4]'
                }`}
              >
                {s === 'ALL' ? `All Status (${count})` : `${s} (${count})`}
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 text-[#8A8479] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search staff, branch, subject..."
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#FAF8F3] border border-[#E4DFD4] rounded-xl focus:outline-none focus:border-[#7E22CE]"
          />
        </div>
      </div>

      {/* Mobile Cards (< md) */}
      <div className="md:hidden space-y-3">
        {isLoading ? (
          <div className="bg-white rounded-2xl border border-[#E4DFD4] p-8 text-center text-xs text-[#8A8479]">
            Loading leave requests...
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[#E4DFD4] p-8 text-center text-xs text-[#8A8479]">
            No leave requests found.
          </div>
        ) : (
          filtered.map((req) => {
            const isPending = req.status === 'PENDING';
            return (
              <div key={req.id} className="bg-white rounded-2xl border border-[#E4DFD4] p-4 space-y-2.5 shadow-2xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-extrabold text-sm text-[#1D1D1B]">{req.employee_name}</div>
                    <div className="text-[11px] text-[#5E5A52]">
                      <span className="font-mono text-[#536B8A]">{req.employee_code}</span> • {req.branch_name}
                    </div>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${
                      req.status === 'APPROVED'
                        ? 'bg-[#E8F4EE] text-[#21845F] border border-[#C5E3D5]'
                        : req.status === 'PENDING'
                        ? 'bg-[#FEFCE8] text-[#854D0E] border border-[#FEF08A]'
                        : 'bg-[#FEE2E2] text-[#DC2626] border border-[#FECACA]'
                    }`}
                  >
                    {req.status}
                  </span>
                </div>

                <div className="text-xs">
                  <div className="font-bold text-[#1D1D1B]">{req.subject}</div>
                  <div className="text-[11px] text-[#21845F] font-mono font-bold mt-0.5">
                    {req.from_date} {req.to_date && req.to_date !== req.from_date ? `to ${req.to_date}` : ''} ({req.days_count} {req.days_count === 1 ? 'Day' : 'Days'})
                  </div>
                  <p className="text-[11px] text-[#5E5A52] mt-1">{req.message}</p>
                </div>

                {req.assigned_to_name && (
                  <div className="text-[10px] font-bold text-[#7E22CE] bg-[#FAF5FF] border border-[#E9D5FF] rounded-lg px-2.5 py-1.5">
                    Assigned to: {req.assigned_to_name}
                    {req.assigned_by_name && <span className="text-[#5E5A52]"> • By: {req.assigned_by_name}</span>}
                  </div>
                )}

                {isPending && req.can_review && (
                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#F0ECE1]">
                    <button
                      onClick={() => {
                        setApproveTarget(req);
                        setApproveNote('');
                      }}
                      disabled={isProcessing}
                      className="px-3 py-1.5 rounded-xl bg-[#21845F] hover:bg-[#1A6B4C] text-white text-xs font-bold cursor-pointer"
                    >
                      Approve
                    </button>
                    <button
                      onClick={() => setRejectTarget(req)}
                      disabled={isProcessing}
                      className="px-3 py-1.5 rounded-xl bg-white border border-[#FECACA] hover:bg-[#FEE2E2] text-[#DC2626] text-xs font-bold cursor-pointer"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Table (>= md) */}
      <div className="hidden md:block bg-white border border-[#E4DFD4] rounded-3xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#FAF8F3] border-b border-[#EBE6DC] text-[#6B6559] uppercase font-bold text-[10px] tracking-wider">
                <th className="px-5 py-3.5">Employee</th>
                <th className="px-5 py-3.5">Branch</th>
                <th className="px-5 py-3.5">Leave & Subject</th>
                <th className="px-5 py-3.5">Dates</th>
                <th className="px-5 py-3.5">Message</th>
                <th className="px-5 py-3.5">Assigned / Status</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0ECE1]">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center text-[#8A8479]">
                    <CalendarDays className="w-5 h-5 mx-auto mb-1 text-[#7E22CE]" />
                    Loading leave requests...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center text-[#8A8479]">
                    No leave requests found.
                  </td>
                </tr>
              ) : (
                filtered.map((req) => {
                  const isPending = req.status === 'PENDING';
                  return (
                    <tr key={req.id} className="hover:bg-[#FAF9F5]">
                      <td className="px-5 py-3.5">
                        <div className="font-extrabold text-[#1D1D1B]">{req.employee_name}</div>
                        <div className="text-[10px] font-mono text-[#536B8A]">{req.employee_code}</div>
                      </td>
                      <td className="px-5 py-3.5">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#FAF8F3] border border-[#E4DFD4] text-[#536B8A]">
                          {req.branch_name}
                        </span>
                      </td>
                      <td className="px-5 py-3.5">
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#EFF6FF] border border-[#BFDBFE] text-[#1D4ED8]">
                          {req.leave_type}
                        </span>
                        <div className="font-bold text-[#1D1D1B] mt-1">{req.subject}</div>
                      </td>
                      <td className="px-5 py-3.5 font-mono">
                        <div className="font-bold text-[#1D1D1B]">
                          {req.from_date} {req.to_date && req.to_date !== req.from_date ? `to ${req.to_date}` : ''}
                        </div>
                        <span className="text-[11px] text-[#21845F] font-bold">
                          {req.days_count} {req.days_count === 1 ? 'Day' : 'Days'}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 max-w-xs">
                        <p className="text-xs text-[#5E5A52] line-clamp-2" title={req.message}>{req.message}</p>
                        {req.reviewed_by_name && (
                          <span className="text-[10px] text-[#8A8479] block mt-0.5">
                            Reviewed by: {req.reviewed_by_name}
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 space-y-1">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                            req.status === 'APPROVED'
                              ? 'bg-[#E8F4EE] text-[#21845F] border border-[#C5E3D5]'
                              : req.status === 'PENDING'
                              ? 'bg-[#FEFCE8] text-[#854D0E] border border-[#FEF08A]'
                              : 'bg-[#FEE2E2] text-[#DC2626] border border-[#FECACA]'
                          }`}
                        >
                          {req.status === 'APPROVED' ? <CheckCircle2 className="w-3 h-3" /> : req.status === 'PENDING' ? <Clock className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                          <span>{req.status}</span>
                        </span>
                        {req.assigned_to_name && (
                          <div className="text-[10px] font-bold text-[#7E22CE] space-y-0.5">
                            <div className="flex items-center gap-1">
                              <UserCheck className="w-3 h-3" />
                              <span>Assigned to: {req.assigned_to_name}</span>
                            </div>
                            {req.assigned_by_name && (
                              <div className="text-[9.5px] font-semibold text-[#5E5A52] pl-4">
                                By: {req.assigned_by_name}
                              </div>
                            )}
                            {Array.isArray((req as any).assignment_history) && (req as any).assignment_history.length > 0 && (
                              <div className="mt-1 pt-1 border-t border-[#D8B4FE]/60 space-y-0.5 text-[9px] font-medium text-[#6B21A8] pl-4">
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
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        {isPending ? (
                          req.can_review ? (
                            <div className="flex items-center justify-end gap-1.5 flex-wrap">
                              <button
                                onClick={() => {
                        setApproveTarget(req);
                        setApproveNote('');
                      }}
                                disabled={isProcessing}
                                className="px-2.5 py-1 rounded-lg bg-[#21845F] hover:bg-[#1A6B4C] text-white text-[11px] font-bold cursor-pointer"
                              >
                                Approve
                              </button>
                              <button
                                onClick={() => setRejectTarget(req)}
                                disabled={isProcessing}
                                className="px-2.5 py-1 rounded-lg bg-white border border-[#FECACA] hover:bg-[#FEE2E2] text-[#DC2626] text-[11px] font-bold cursor-pointer"
                              >
                                Reject
                              </button>
                            </div>
                          ) : (
                            <div className="text-[11px] font-bold text-[#7E22CE] text-right">
                              <div>Assigned to: {req.assigned_to_name}</div>
                              {req.assigned_by_name && (
                                <div className="text-[10px] font-semibold text-[#5E5A52]">
                                  Assigned by: {req.assigned_by_name}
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

      {approveTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <h3 className="font-bold text-base text-[#1D1D1B]">Approve Leave Request</h3>
            <p className="text-xs text-[#6B6559]">
              For {approveTarget.employee_name} ({approveTarget.leave_type})
            </p>
            <form onSubmit={handleApproveSubmit} className="space-y-4">
              <textarea
                rows={3}
                value={approveNote}
                onChange={(e) => setApproveNote(e.target.value)}
                placeholder="Optional approval note..."
                className="w-full p-3 text-xs border border-[#E4DFD4] rounded-xl focus:outline-none focus:border-emerald-600"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setApproveTarget(null);
                    setApproveNote('');
                  }}
                  className="px-4 py-2 text-xs font-bold text-[#5E5A52] bg-[#FAF8F3] rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isProcessing}
                  className="px-4 py-2 text-xs font-bold text-white bg-[#21845F] hover:bg-[#196B4C] rounded-xl cursor-pointer"
                >
                  {isProcessing ? 'Approving...' : 'Confirm Approval'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {rejectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <h3 className="font-bold text-base text-[#1D1D1B]">Decline Leave Request</h3>
            <p className="text-xs text-[#6B6559]">
              For {rejectTarget.employee_name} ({rejectTarget.leave_type})
            </p>
            <form onSubmit={handleRejectSubmit} className="space-y-4">
              <textarea
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Reason for declining..."
                required
                className="w-full p-3 text-xs border border-[#E4DFD4] rounded-xl focus:outline-none focus:border-red-500"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRejectTarget(null)}
                  className="px-4 py-2 text-xs font-bold text-[#5E5A52] bg-[#FAF8F3] rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isProcessing}
                  className="px-4 py-2 text-xs font-bold text-white bg-red-600 rounded-xl cursor-pointer"
                >
                  {isProcessing ? 'Saving...' : 'Confirm Decline'}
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
          await handleAssign(target.leaveId, target.value);
        }}
        onClose={() => setPendingAssign(null)}
      />
    </div>
  );
};
