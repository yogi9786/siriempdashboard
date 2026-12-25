import React, { useEffect, useState } from 'react';
import { CalendarDays, CheckCircle2, Clock, RefreshCw, XCircle } from 'lucide-react';
import api from '../../../api/client';
import { useToast } from '../../../context/ToastContext';
import { LoadingSpinner } from '../../../components/shared/ui/LoadingSpinner';
import { ConfirmDialog } from '../../../components/shared/ui/ConfirmDialog';

export const ManagerLeavesPage: React.FC = () => {
  const { success, error: toastError } = useToast();
  const [pendingLeaves, setPendingLeaves] = useState<any[]>([]);
  const [leaveAssignees, setLeaveAssignees] = useState<
    Array<{ role: string; user_id: number | null; branch_id?: number | null; name: string; label: string }>
  >([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [rejectTarget, setRejectTarget] = useState<any | null>(null);
  const [approveTarget, setApproveTarget] = useState<any | null>(null);
  const [approveNote, setApproveNote] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [pendingAssign, setPendingAssign] = useState<{
    leaveId: number;
    value: string;
    targetLabel: string;
    employeeName: string;
  } | null>(null);

  const fetchLeaves = async () => {
    try {
      setIsLoading(true);
      const [res, assigneesRes] = await Promise.all([
        api.get('/api/v1/customers/leaves/pending'),
        api.get('/api/v1/customers/leaves/assignees'),
      ]);
      setPendingLeaves(res.data || []);
      setLeaveAssignees(assigneesRes.data || []);
    } catch {
      toastError('Failed to load leave requests.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchLeaves();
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
  }, []);

  const handleApproveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!approveTarget) return;
    try {
      setIsProcessing(true);
      await api.post(`/api/v1/customers/leaves/${approveTarget.id}/review`, {
        status: 'APPROVED',
        notes: approveNote.trim(),
      });
      success('Leave request approved successfully.');
      setApproveTarget(null);
      setApproveNote('');
      fetchLeaves();
    } catch (err: any) {
      toastError(err?.response?.data?.detail || 'Failed to approve leave request.');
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
      const res = await api.post(`/api/v1/customers/leaves/${leaveId}/assign`, {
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

  const handleRejectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    try {
      setIsProcessing(true);
      await api.post(`/api/v1/customers/leaves/${rejectTarget.id}/review`, {
        status: 'REJECTED',
        rejection_reason: rejectReason.trim() || 'Declined by branch manager.',
      });
      success('Leave request declined.');
      setRejectTarget(null);
      setRejectReason('');
      fetchLeaves();
    } catch (err: any) {
      toastError(err?.response?.data?.detail || 'Failed to decline leave request.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-10 py-6 space-y-6">
      <div className="bg-white border border-[#E4DFD4] rounded-3xl p-6 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FEF3C7] border border-[#FDE68A] text-[#D97706] text-xs font-bold mb-2">
            <CalendarDays className="w-3.5 h-3.5" />
            <span>Leave Approvals</span>
          </span>
          <h1 className="text-xl sm:text-2xl font-black text-[#1D1D1B]">Employee Leave Requests</h1>
          <p className="text-xs sm:text-sm text-[#6B6559] mt-0.5">
            Review, approve, reject, or assign leave requests to Admin, HR, or a manager in the same branch.
          </p>
        </div>

        <button
          onClick={fetchLeaves}
          className="px-3.5 py-2 rounded-xl bg-[#FAF8F3] hover:bg-[#F2EDE4] border border-[#E4DFD4] text-xs font-bold text-[#536B8A] inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      <div className="bg-white border border-[#E4DFD4] rounded-3xl overflow-hidden shadow-2xs">
        {isLoading ? (
          <div className="py-14 flex justify-center">
            <LoadingSpinner message="Loading leave requests..." />
          </div>
        ) : pendingLeaves.length === 0 ? (
          <div className="py-14 text-center text-[#8A8479] text-xs font-semibold">
            No pending leave requests right now.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-[#1D1D1B]">
              <thead className="bg-[#FAF8F3] text-[#6B6559] uppercase font-bold text-[11px] tracking-wider border-b border-[#E4DFD4]">
                <tr>
                  <th className="px-5 py-3.5">Employee</th>
                  <th className="px-5 py-3.5">Type & Subject</th>
                  <th className="px-5 py-3.5">Dates & Days</th>
                  <th className="px-5 py-3.5">Reason</th>
                  <th className="px-5 py-3.5">Applied On</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0ECE1]">
                {pendingLeaves.map((req) => {
                  const branchFilteredAssignees = leaveAssignees.filter(
                    (a) =>
                      a.role !== 'ADMIN' &&
                      a.role !== 'SUPER_ADMIN' &&
                      (a.role !== 'MANAGER' || a.branch_id === req.branch_id)
                  );
                  return (
                    <tr key={req.id} className="hover:bg-[#FAF9F5]">
                      <td className="px-5 py-3.5">
                        <div className="font-extrabold text-[#1D1D1B]">{req.employee_name}</div>
                        <div className="text-[10px] font-mono text-[#536B8A]">{req.employee_code}</div>
                        {req.branch_name && (
                          <div className="text-[10px] text-[#8A8479] font-semibold">{req.branch_name}</div>
                        )}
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
                        <p className="text-xs text-[#5E5A52] line-clamp-2" title={req.message}>
                          {req.message}
                        </p>
                      </td>
                      <td className="px-5 py-3.5 text-[#8A8479] font-mono text-[11px]">
                        {req.created_at?.slice(0, 10)}
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <div className="flex flex-col items-end gap-1.5">
                          {req.assigned_to_name && (
                            <div className="px-2.5 py-1 rounded-lg bg-[#F3E8FF] border border-[#D8B4FE] text-[#7E22CE] text-[10px] font-bold text-right">
                              <div>Assigned to: {req.assigned_to_name}</div>
                              {req.assigned_by_name && (
                                <div className="text-[9.5px] font-semibold text-[#5E5A52]">
                                  Assigned by: {req.assigned_by_name}
                                </div>
                              )}
                              {Array.isArray(req.assignment_history) && req.assignment_history.length > 0 && (
                                <div className="mt-1 pt-1 border-t border-[#D8B4FE]/60 space-y-0.5 text-[9px] font-medium text-[#6B21A8]">
                                  {req.assignment_history.map((h: any, idx: number) => (
                                    <div key={idx}>
                                      {idx + 1}. {h.from} → {h.to}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                          {req.can_review !== false && (
                            <div className="flex items-center justify-end gap-1.5 flex-wrap">
                              <button
                                onClick={() => {
                                  setApproveTarget(req);
                                  setApproveNote('');
                                }}
                                disabled={isProcessing}
                                className="px-3 py-1.5 rounded-lg bg-[#21845F] hover:bg-[#1A6B4C] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer shadow-2xs"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Approve</span>
                              </button>
                              <button
                                onClick={() => setRejectTarget(req)}
                                disabled={isProcessing}
                                className="px-3 py-1.5 rounded-lg bg-white border border-[#FECACA] hover:bg-[#FEE2E2] text-[#DC2626] text-xs font-bold inline-flex items-center gap-1 cursor-pointer shadow-2xs"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                <span>Reject</span>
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
                                className="w-[105px] max-w-[115px] px-2 py-1.5 rounded-lg bg-[#FAF8F3] border border-[#D8B4FE] text-[#7E22CE] text-xs font-bold cursor-pointer truncate"
                              >
                                <option value="">Assign...</option>
                                {branchFilteredAssignees.map((a) => (
                                  <option key={`${a.role}-${a.user_id ?? 'none'}`} value={`${a.role}::${a.user_id ?? 'null'}`}>
                                    {a.label}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {approveTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-[#1D1D1B]">Approve Leave Request</h3>
                <p className="text-xs text-[#6B6559]">
                  For {approveTarget.employee_name} ({approveTarget.leave_type})
                </p>
              </div>
            </div>
            <form onSubmit={handleApproveSubmit} className="space-y-4">
              <textarea
                rows={3}
                value={approveNote}
                onChange={(e) => setApproveNote(e.target.value)}
                placeholder="Optional approval note for employee..."
                className="w-full rounded-xl border border-[#E4DFD4] bg-[#FAF8F3] px-3 py-2 text-xs"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setApproveTarget(null);
                    setApproveNote('');
                  }}
                  className="px-4 py-2 rounded-xl bg-[#FAF8F3] border border-[#E4DFD4] text-xs font-bold text-[#6B6559] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isProcessing}
                  className="px-4 py-2 rounded-xl bg-[#21845F] hover:bg-[#196B4C] text-white text-xs font-bold cursor-pointer"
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
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-red-100 text-red-600 flex items-center justify-center">
                <XCircle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-[#1D1D1B]">Decline Leave Request</h3>
                <p className="text-xs text-[#6B6559]">
                  For {rejectTarget.employee_name} ({rejectTarget.leave_type})
                </p>
              </div>
            </div>
            <form onSubmit={handleRejectSubmit} className="space-y-4">
              <textarea
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Reason for declining leave request..."
                className="w-full rounded-xl border border-[#E4DFD4] bg-[#FAF8F3] px-3 py-2 text-xs"
                required
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setRejectTarget(null);
                    setRejectReason('');
                  }}
                  className="px-4 py-2 rounded-xl bg-[#FAF8F3] border border-[#E4DFD4] text-xs font-bold text-[#6B6559] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isProcessing}
                  className="px-4 py-2 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-bold cursor-pointer"
                >
                  Confirm Decline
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
