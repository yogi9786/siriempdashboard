import React, { useEffect, useState, useMemo } from 'react';
import {
  FileText,
  Search,
  Bell,
  Clock,
  CheckCircle2,
  Calendar,
  Phone,
  User,
  Eye,
  RotateCcw,
  Building2,
  FileImage,
  MessageSquare,
  Sparkles,
  ArrowUpRight,
  SlidersHorizontal,
} from 'lucide-react';
import { CustomerActivity } from '../../../types';
import { LoadingSpinner } from '../ui/LoadingSpinner';
import { EmptyState } from '../ui/EmptyState';
import { Button } from '../ui/Button';
import { CustomerActivityViewModal } from './CustomerActivityViewModal';
import { useToast } from '../../../context/ToastContext';
import { getMediaUrl } from '../../../utils/media';
import api from '../../../api/client';

interface CustomerReportsViewProps {
  mode: 'manager' | 'admin';
  branchId?: number | null;
}

export const CustomerReportsView: React.FC<CustomerReportsViewProps> = ({
  mode,
  branchId,
}) => {
  const { success, error: toastError } = useToast();
  const isAdmin = mode === 'admin';

  const [reports, setReports] = useState<CustomerActivity[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const [searchTerm, setSearchTerm] = useState<string>('');
  const [followupFilter, setFollowupFilter] = useState<string>('all');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');

  const [viewingActivity, setViewingActivity] = useState<CustomerActivity | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  // Follow-up Modal State
  const [followupTarget, setFollowupTarget] = useState<CustomerActivity | null>(null);
  const [followupStatus, setFollowupStatus] = useState<string>('Followed Up');
  const [followupNote, setFollowupNote] = useState<string>('');
  const [nextFollowupDate, setNextFollowupDate] = useState<string>('');
  const [isSavingFollowup, setIsSavingFollowup] = useState<boolean>(false);

  const fetchReports = async () => {
    try {
      setIsLoading(true);
      const params: Record<string, any> = {};
      if (isAdmin && branchId) params.branch_id = branchId;
      if (followupFilter !== 'all') params.followup_status = followupFilter;
      if (fromDate) params.from_date = fromDate;
      if (toDate) params.to_date = toDate;
      if (searchTerm.trim()) params.search = searchTerm.trim();

      const endpoint = isAdmin ? '/api/v1/admin/reports' : '/api/v1/customers/reports';
      const res = await api.get<CustomerActivity[]>(endpoint, { params });
      setReports(res.data || []);
    } catch (err) {
      console.error('Failed to load customer reports:', err);
      toastError('Failed to fetch customer reports.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchReports();
  }, [mode, branchId, followupFilter, fromDate, toDate]);

  const todayIso = new Date().toISOString().split('T')[0];

  const filteredReports = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return reports;
    return reports.filter((r) => {
      return (
        (r.customer_name || '').toLowerCase().includes(q) ||
        (r.phone_number || '').toLowerCase().includes(q) ||
        (r.employee_name || '').toLowerCase().includes(q) ||
        (r.branch_name || '').toLowerCase().includes(q) ||
        (r.report_description || '').toLowerCase().includes(q)
      );
    });
  }, [reports, searchTerm]);

  const stats = useMemo(() => {
    let dueCount = 0;
    let pendingCount = 0;
    let completedCount = 0;
    reports.forEach((r) => {
      const st = r.report_followup_status || 'Pending';
      if (st === 'Completed') {
        completedCount++;
      } else {
        pendingCount++;
        if (r.report_followup_date && r.report_followup_date <= todayIso) {
          dueCount++;
        }
      }
    });
    return {
      total: reports.length,
      dueCount,
      pendingCount,
      completedCount,
    };
  }, [reports, todayIso]);

  const openFollowupModal = (item: CustomerActivity) => {
    setFollowupTarget(item);
    setFollowupStatus(item.report_followup_status || 'Followed Up');
    setFollowupNote(item.report_followup_note || '');
    setNextFollowupDate(item.report_followup_date || '');
  };

  const handleSaveFollowup = async () => {
    if (!followupTarget) return;
    try {
      setIsSavingFollowup(true);
      const endpoint = isAdmin
        ? `/api/v1/admin/reports/${followupTarget.id}/followup`
        : `/api/v1/customers/${followupTarget.id}/report-followup`;
      await api.post(endpoint, {
        status: followupStatus,
        note: followupNote.trim() || null,
        next_followup_date: nextFollowupDate || null,
      });
      success('Follow-up reminder updated.');
      setFollowupTarget(null);
      fetchReports();
      if (isAdmin) {
        window.dispatchEvent(new Event('admin-notifications-refresh'));
      }
    } catch (err: any) {
      toastError(err?.response?.data?.detail || 'Failed to update follow-up reminder.');
    } finally {
      setIsSavingFollowup(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Luxury Concierge Header Banner */}
      <div className="rounded-3xl bg-linear-to-r from-[#18181B] via-[#231F20] to-[#2E1065] text-white p-5 sm:p-6 shadow-md border border-[#3F3F46]/60">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-[#E5C378]/15 border border-[#E5C378]/40 text-[#E5C378] flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-extrabold uppercase tracking-widest px-2 py-0.5 rounded-full bg-[#E5C378]/20 text-[#FDE68A] border border-[#E5C378]/30">
                  {isAdmin ? 'Enterprise HQ Ledger' : 'Showroom Concierge'}
                </span>
                <span className="text-[10px] font-semibold text-[#A1A1AA]">
                  Customisation &amp; Follow-up Desk
                </span>
              </div>
              <h1 className="text-lg sm:text-xl font-black tracking-tight mt-1">
                Customer Reports &amp; Follow-up Reminders
              </h1>
              <p className="text-xs text-[#D4D4D8] mt-0.5">
                {isAdmin
                  ? 'Compact vertical dossier of all showroom reports, design queries, attachments, and scheduled follow-ups.'
                  : 'Track customer design queries, negotiations, uploaded images, and timely follow-up reminders.'}
              </p>
            </div>
          </div>

          {/* Compact Vertical Metric Pills */}
          <div className="grid grid-cols-4 gap-2 shrink-0">
            <div className="px-3 py-2 rounded-2xl bg-white/5 border border-white/10 text-center">
              <div className="text-base sm:text-lg font-black text-white leading-tight">{stats.total}</div>
              <div className="text-[9px] font-bold uppercase tracking-wider text-[#A1A1AA] mt-0.5">Total</div>
            </div>
            <div className="px-3 py-2 rounded-2xl bg-[#F59E0B]/15 border border-[#F59E0B]/40 text-center">
              <div className="text-base sm:text-lg font-black text-[#FCD34D] leading-tight">{stats.dueCount}</div>
              <div className="text-[9px] font-bold uppercase tracking-wider text-[#FDE68A] mt-0.5">Due Now</div>
            </div>
            <div className="px-3 py-2 rounded-2xl bg-[#A855F7]/15 border border-[#A855F7]/40 text-center">
              <div className="text-base sm:text-lg font-black text-[#E9D5FF] leading-tight">{stats.pendingCount}</div>
              <div className="text-[9px] font-bold uppercase tracking-wider text-[#D8B4FE] mt-0.5">Active</div>
            </div>
            <div className="px-3 py-2 rounded-2xl bg-[#10B981]/15 border border-[#10B981]/40 text-center">
              <div className="text-base sm:text-lg font-black text-[#6EE7B7] leading-tight">{stats.completedCount}</div>
              <div className="text-[9px] font-bold uppercase tracking-wider text-[#A7F3D0] mt-0.5">Done</div>
            </div>
          </div>
        </div>
      </div>

      {/* Sleek Filter Bar */}
      <div className="p-3.5 rounded-2xl bg-white border border-[#E4DFD4] shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'all', label: 'All Reports' },
              { id: 'due', label: 'Due / Overdue' },
              { id: 'Pending', label: 'Pending' },
              { id: 'Followed Up', label: 'Followed Up' },
              { id: 'Completed', label: 'Completed' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFollowupFilter(tab.id)}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                  followupFilter === tab.id
                    ? 'bg-[#18181B] text-[#E5C378] shadow-xs'
                    : 'bg-[#FAF8F3] text-[#5E5A52] hover:bg-[#F2EDE4] border border-[#E4DFD4]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={fetchReports}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FAF8F3] hover:bg-[#F2EDE4] border border-[#E4DFD4] text-[11px] font-bold text-[#1D1D1B] cursor-pointer transition-colors"
          >
            <RotateCcw className={`w-3 h-3 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#8A8479] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search customer, phone, staff, query..."
              className="w-full pl-8 pr-3 py-2 text-xs input-luxury-beige rounded-xl"
            />
          </div>
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#8A8479] shrink-0 hidden sm:block" />
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="w-full px-3 py-2 text-xs input-luxury-beige rounded-xl"
              title="From Date"
            />
          </div>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="w-full px-3 py-2 text-xs input-luxury-beige rounded-xl"
            title="To Date"
          />
        </div>
      </div>

      {/* Compact Horizontal Report Dossier Strips */}
      {isLoading ? (
        <LoadingSpinner message="Loading customer reports..." />
      ) : filteredReports.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No Reports Found"
          description="No customer log reports match your current filters."
        />
      ) : (
        <div className="space-y-2.5">
          {filteredReports.map((item) => {
            const st = item.report_followup_status || 'Pending';
            const isCompleted = st === 'Completed';
            const isDue =
              !isCompleted &&
              Boolean(item.report_followup_date && item.report_followup_date <= todayIso);

            const accentLeft = isCompleted
              ? 'border-l-[#10B981]'
              : isDue
              ? 'border-l-[#F59E0B]'
              : 'border-l-[#7E22CE]';

            return (
              <div
                key={item.id}
                className={`group rounded-2xl bg-white border border-l-4 ${accentLeft} shadow-2xs hover:shadow-md transition-all px-4 py-3 ${
                  isDue ? 'border-[#F59E0B]/70 ring-1 ring-[#FDE68A]/70' : 'border-[#E4DFD4]'
                }`}
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-12 gap-3 2xl:items-center">
                  {/* 1. Ticket # + Branch + Status */}
                  <div className="flex flex-wrap sm:flex-col sm:items-start gap-1.5 min-w-0 2xl:col-span-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] font-mono font-extrabold px-2 py-0.5 rounded-md bg-[#18181B] text-[#E5C378]">
                        #{item.id}
                      </span>
                      {isAdmin && item.branch_name && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-[#FAF8F3] border border-[#E4DFD4] text-[#334155] truncate max-w-[110px]">
                          <Building2 className="w-2.5 h-2.5 text-[#7E22CE] shrink-0" />
                          <span className="truncate">{item.branch_name}</span>
                        </span>
                      )}
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border inline-flex items-center gap-1 ${
                        isCompleted
                          ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
                          : isDue
                          ? 'bg-[#FEF3C7] text-[#B45309] border-[#F59E0B]'
                          : 'bg-[#F5F3FF] text-[#6D28D9] border-[#DDD6FE]'
                      }`}
                    >
                      {isCompleted ? (
                        <CheckCircle2 className="w-2.5 h-2.5" />
                      ) : (
                        <Clock className="w-2.5 h-2.5" />
                      )}
                      <span>{isDue ? `DUE • ${st}` : st}</span>
                    </span>
                  </div>

                  {/* 2. Customer & Phone */}
                  <div className="sm:border-l sm:border-[#F0ECE1] sm:pl-3 min-w-0 2xl:col-span-2">
                    <div className="text-[9px] font-bold uppercase tracking-wider text-[#8A8479] flex items-center gap-1">
                      <User className="w-2.5 h-2.5 text-[#1D1D1B]" />
                      <span>Customer</span>
                    </div>
                    <div className="text-xs font-extrabold text-[#1D1D1B] truncate">
                      {item.customer_name || 'Customer'}
                    </div>
                    <div className="text-[11px] font-mono text-[#5E5A52] flex items-center gap-1 mt-0.5 truncate">
                      <Phone className="w-2.5 h-2.5 text-[#7E22CE] shrink-0" />
                      <span>{item.phone_number || '—'}</span>
                    </div>
                  </div>

                  {/* 3. Staff & Visit Date */}
                  <div className="lg:border-l lg:border-[#F0ECE1] lg:pl-3 min-w-0 2xl:col-span-2">
                    <div className="text-[9px] font-bold uppercase tracking-wider text-[#8A8479]">
                      Attended By
                    </div>
                    <div className="text-xs font-bold text-[#1D1D1B] truncate">
                      {item.employee_name || 'Staff'}
                    </div>
                    <div className="text-[11px] text-[#6B6559] flex items-center gap-1 mt-0.5">
                      <Calendar className="w-2.5 h-2.5 text-[#D97706] shrink-0" />
                      <span>{item.activity_date}</span>
                    </div>
                  </div>

                  {/* 4. Follow-up Reminder */}
                  <div className="sm:border-l sm:border-[#F0ECE1] sm:pl-3 min-w-0 2xl:col-span-2 2xl:order-5">
                    <div className="text-[9px] font-extrabold uppercase tracking-wider text-[#92400E] flex items-center gap-1">
                      <Bell className={`w-2.5 h-2.5 ${isDue ? 'text-[#D97706]' : 'text-[#7E22CE]'}`} />
                      <span>Follow-up</span>
                    </div>
                    <div className="text-xs font-extrabold text-[#1D1D1B] mt-0.5">
                      {item.report_followup_date || 'Not scheduled'}
                    </div>
                    {item.report_followup_by && (
                      <div className="text-[10px] font-bold text-[#7E22CE] truncate mt-0.5">
                        Updated by {item.report_followup_by}
                      </div>
                    )}
                    {item.report_followup_note && (
                      <p
                        className="text-[10px] text-[#5E5A52] truncate mt-0.5"
                        title={item.report_followup_note}
                      >
                        {item.report_followup_note}
                      </p>
                    )}
                  </div>

                  {/* 5. Report / Query + Images + Actions (full-width clean strip below on laptop/tablet, inline on 2xl) */}
                  <div className="sm:col-span-2 lg:col-span-4 2xl:col-span-4 2xl:order-4 pt-2.5 2xl:pt-0 border-t 2xl:border-t-0 border-[#F0ECE1] 2xl:border-l 2xl:pl-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
                    <div className="flex-1 min-w-0">
                      <div className="text-[9px] font-extrabold uppercase tracking-wider text-[#6D28D9] flex items-center gap-1 mb-0.5">
                        <Sparkles className="w-2.5 h-2.5 shrink-0" />
                        <span>Report / Query</span>
                      </div>
                      <p
                        className="text-xs text-[#1D1D1B] line-clamp-2 leading-snug break-words"
                        title={item.report_description || ''}
                      >
                        {item.report_description || 'No description provided.'}
                      </p>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 flex-wrap">
                      {Array.isArray(item.report_images) && item.report_images.length > 0 && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          {item.report_images.slice(0, 3).map((imgUrl, idx) => (
                            <button
                              key={`${imgUrl}-${idx}`}
                              type="button"
                              onClick={() => setLightboxUrl(getMediaUrl(imgUrl))}
                              className="w-9 h-9 rounded-lg overflow-hidden border border-[#E4DFD4] shrink-0 hover:scale-105 transition-transform cursor-pointer"
                            >
                              <img
                                src={getMediaUrl(imgUrl)}
                                alt={`Report ${item.id} attachment ${idx + 1}`}
                                className="w-full h-full object-cover"
                              />
                            </button>
                          ))}
                          {item.report_images.length > 3 && (
                            <button
                              type="button"
                              onClick={() => setViewingActivity(item)}
                              className="w-9 h-9 rounded-lg bg-[#FAF8F3] border border-[#E4DFD4] text-[10px] font-extrabold text-[#5E5A52] flex items-center justify-center cursor-pointer"
                            >
                              +{item.report_images.length - 3}
                            </button>
                          )}
                        </div>
                      )}

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setViewingActivity(item)}
                          className="py-1.5 px-2.5 rounded-xl bg-[#FAF8F3] hover:bg-[#F2EDE4] border border-[#E4DFD4] text-[11px] font-bold text-[#1D1D1B] inline-flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <Eye className="w-3.5 h-3.5 text-[#5E5A52]" />
                          <span>View</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openFollowupModal(item)}
                      className="py-1.5 px-3 rounded-xl bg-[#7E22CE] hover:bg-[#6B21A8] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shadow-2xs transition-colors"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Follow Up</span>
                      <ArrowUpRight className="w-3 h-3 opacity-80" />
                    </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Full Customer Activity View Modal */}
      <CustomerActivityViewModal
        isOpen={!!viewingActivity}
        onClose={() => setViewingActivity(null)}
        activity={viewingActivity}
        onFollowUp={(act) => {
          setViewingActivity(null);
          openFollowupModal(act);
        }}
        onFollowUpUpdated={fetchReports}
      />

      {/* Follow-up Update Modal */}
      {followupTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
          onClick={() => setFollowupTarget(null)}
        >
          <div
            className="bg-white border border-[#E4DFD4] rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-[#1D1D1B]">
                Update Follow-up Reminder
              </h3>
              <button
                type="button"
                onClick={() => setFollowupTarget(null)}
                className="w-7 h-7 rounded-full hover:bg-[#FAF8F3] text-[#6B6559] font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="text-xs text-[#5E5A52]">
              Customer: <strong className="text-[#1D1D1B]">{followupTarget.customer_name}</strong>
              {followupTarget.phone_number ? ` (${followupTarget.phone_number})` : ''}
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold text-[#1D1D1B] mb-1">
                  Follow-up Status
                </label>
                <select
                  value={followupStatus}
                  onChange={(e) => setFollowupStatus(e.target.value)}
                  className="w-full text-xs font-semibold select-luxury-slate rounded-xl px-3 py-2"
                >
                  <option value="Pending">Pending</option>
                  <option value="Followed Up">Followed Up</option>
                  <option value="Completed">Completed</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#1D1D1B] mb-1">
                  Follow-up Reminder Date
                </label>
                <input
                  type="date"
                  value={nextFollowupDate}
                  onChange={(e) => setNextFollowupDate(e.target.value)}
                  className="w-full text-xs input-luxury-beige rounded-xl px-3 py-2"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#1D1D1B] mb-1">
                  Follow-up Note
                </label>
                <textarea
                  rows={3}
                  value={followupNote}
                  onChange={(e) => setFollowupNote(e.target.value)}
                  placeholder="Enter follow-up outcome, customer response, or next action..."
                  className="w-full text-xs input-luxury-beige rounded-xl px-3 py-2 resize-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setFollowupTarget(null)}
                disabled={isSavingFollowup}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={handleSaveFollowup}
                disabled={isSavingFollowup}
                className="bg-[#7E22CE] hover:bg-[#6B21A8] text-white"
              >
                {isSavingFollowup ? 'Saving...' : 'Save Follow-up'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Image Lightbox */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm"
          onClick={() => setLightboxUrl(null)}
        >
          <div
            className="relative max-w-3xl w-full max-h-[90vh] flex flex-col items-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-full flex items-center justify-between pb-3 text-white">
              <span className="text-sm font-bold flex items-center gap-2">
                <FileImage className="w-4 h-4 text-amber-400" />
                Report Image Preview
              </span>
              <button
                type="button"
                onClick={() => setLightboxUrl(null)}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="w-full rounded-2xl overflow-hidden bg-black flex items-center justify-center border border-white/10 shadow-2xl">
              <img
                src={lightboxUrl}
                alt="Report Attachment"
                className="max-h-[80vh] w-auto max-w-full object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
