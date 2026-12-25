import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  ClipboardList,
  Star,
  Search,
  CheckCircle2,
  XCircle,
  Clock,
  Send,
  Copy,
  ExternalLink,
  ThumbsUp,
  MessageSquare,
  Building2,
  Eye,
  Download,
  Calendar,
  X,
} from 'lucide-react';
import { LoadingSpinner } from '../../../components/shared/ui/LoadingSpinner';
import { EmptyState } from '../../../components/shared/ui/EmptyState';
import { Modal } from '../../../components/shared/ui/Modal';
import { useToast } from '../../../context/ToastContext';
import { Branch } from '../../../types';
import api from '../../../api/client';
import { FeedbackResponseItem, FeedbackLinkItem, FeedbackStats } from './types';

export const FeedbackFormResponsesPage: React.FC = () => {
  const location = useLocation();
  const { success, error: toastError } = useToast();

  const isAdmin = location.pathname.startsWith('/admin') || location.pathname.startsWith('/telecaller');
  const isAdminOrHr = isAdmin || location.pathname.startsWith('/hr');

  const [activeTab, setActiveTab] = useState<'responses' | 'links'>(isAdmin ? 'responses' : 'links');
  const [stats, setStats] = useState<FeedbackStats | null>(null);
  const [responses, setResponses] = useState<FeedbackResponseItem[]>([]);
  const [links, setLinks] = useState<FeedbackLinkItem[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchFilter, setBranchFilter] = useState<string>('all');
  const [ratingFilter, setRatingFilter] = useState<string>('all');
  const [recommendFilter, setRecommendFilter] = useState<string>('all');
  const [linkStatusFilter, setLinkStatusFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [sendingLinkId, setSendingLinkId] = useState<number | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [viewingResponse, setViewingResponse] = useState<FeedbackResponseItem | null>(null);

  useEffect(() => {
    if (isAdminOrHr) {
      api.get<Branch[]>('/api/v1/auth/branches').then((res) => setBranches(res.data || [])).catch(() => {});
    }
  }, [isAdminOrHr]);

  const fetchData = async () => {
    try {
      setIsLoading(true);
      const baseParams: Record<string, any> = {};
      if (isAdminOrHr && branchFilter !== 'all') {
        baseParams.branch_id = parseInt(branchFilter, 10);
      }
      if (searchTerm.trim()) {
        baseParams.search = searchTerm.trim();
      }
      if (fromDate) baseParams.from_date = fromDate;
      if (toDate) baseParams.to_date = toDate;

      const statsParams: Record<string, any> = {};
      if (isAdminOrHr && branchFilter !== 'all') statsParams.branch_id = parseInt(branchFilter, 10);
      if (fromDate) statsParams.from_date = fromDate;
      if (toDate) statsParams.to_date = toDate;

      const respParams = { ...baseParams };
      if (ratingFilter !== 'all') respParams.rating = parseInt(ratingFilter, 10);
      if (recommendFilter !== 'all') respParams.recommend = recommendFilter;

      const linkParams = { ...baseParams };
      if (linkStatusFilter !== 'all') linkParams.status_filter = linkStatusFilter;

      const [statsRes, respRes, linksRes] = await Promise.all([
        api.get<FeedbackStats>('/api/v1/feedback-forms/stats', { params: statsParams }),
        isAdmin
          ? api.get<FeedbackResponseItem[]>('/api/v1/feedback-forms/responses', { params: respParams })
          : Promise.resolve({ data: [] as FeedbackResponseItem[] }),
        api.get<FeedbackLinkItem[]>('/api/v1/feedback-forms/links', { params: linkParams }),
      ]);
      setStats(statsRes.data);
      setResponses(respRes.data || []);
      setLinks(linksRes.data || []);
      setSelectedIds(new Set());
    } catch (err) {
      console.error('Failed to load feedback form database:', err);
      toastError('Failed to load customer feedback form database.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [branchFilter, ratingFilter, recommendFilter, linkStatusFilter, searchTerm, fromDate, toDate]);

  const toggleSelectAll = () => {
    if (selectedIds.size === responses.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(responses.map((r) => r.id)));
    }
  };

  const toggleSelectRow = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleExportCsv = () => {
    const rowsToExport = selectedIds.size > 0
      ? responses.filter((r) => selectedIds.has(r.id))
      : responses;
    if (rowsToExport.length === 0) {
      toastError('No feedback responses to export.');
      return;
    }
    const headers = [
      'Submitted Date',
      'Customer Name',
      'Phone / WhatsApp',
      'Branch',
      '1. Staff Name',
      '2. Staff Support',
      '3. Product Explained',
      '4. Visit Source',
      '5. Overall Rating',
      '6. Will Recommend',
      '7. Suggestions',
    ];
    const escapeCsv = (val: any) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const csvLines = [
      headers.map(escapeCsv).join(','),
      ...rowsToExport.map((r) =>
        [
          new Date(r.submitted_at).toLocaleString('en-IN'),
          r.customer_name,
          r.whatsapp_number || r.phone_number || '',
          r.branch_name || 'Showroom',
          r.staff_name || '',
          r.staff_supported,
          r.product_explained,
          r.how_did_you_know,
          r.overall_rating,
          r.will_recommend,
          r.suggestions || '',
        ]
          .map(escapeCsv)
          .join(',')
      ),
    ];
    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `customer_feedback_responses_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    success(`Exported ${rowsToExport.length} feedback response(s).`);
  };

  const handleCopyLink = (url: string) => {
    navigator.clipboard.writeText(url);
    success('Unique customer feedback link copied!');
  };

  const handleSendNow = async (linkId: number) => {
    try {
      setSendingLinkId(linkId);
      const res = await api.post(`/api/v1/feedback-forms/links/${linkId}/send-now`);
      if (res.data?.success) {
        success('Feedback form link sent via WhatsApp!');
      } else {
        toastError(res.data?.error || 'Failed to send feedback link.');
      }
      fetchData();
    } catch (err: any) {
      toastError(err?.response?.data?.detail || 'Failed to dispatch feedback link.');
    } finally {
      setSendingLinkId(null);
    }
  };

  return (
    <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-5 sm:space-y-6 pb-16">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#EBE6DC] pb-5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-[#7E22CE] bg-[#F3E8FF] px-2.5 py-1 rounded-full border border-[#D8B4FE]">
              Customer Feedback Form Database
            </span>
            <span className="text-xs text-[#8A8479] font-medium">
              {stats?.total_responses ?? responses.length} Submitted Responses
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-[#1D1D1B] tracking-tight mt-1">
            Customer Feedback Form Responses
          </h1>
          <p className="text-xs text-[#8A8479] font-medium mt-0.5">
            Unique per-customer feedback links dispatched 12 hours after manager-approved WhatsApp messages
          </p>
        </div>
      </div>

      {/* KPI Cards */}
      {isAdmin ? (
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white border border-[#E4DFD4] rounded-2xl p-4 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#5E5A52]">Total Filled</span>
          <p className="text-2xl font-black text-[#1D1D1B] mt-1">{stats?.total_responses ?? 0}</p>
        </div>
        <div className="bg-white border border-[#E4DFD4] rounded-2xl p-4 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#5E5A52]">Avg Rating</span>
          <p className="text-2xl font-black text-amber-600 mt-1 flex items-center gap-1">
            {(stats?.average_rating ?? 0).toFixed(1)} <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
          </p>
        </div>
        <div className="bg-white border border-[#E4DFD4] rounded-2xl p-4 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#5E5A52]">Staff Support</span>
          <p className="text-2xl font-black text-[#21845F] mt-1">{stats?.staff_supported_yes_pct ?? 0}%</p>
        </div>
        <div className="bg-white border border-[#E4DFD4] rounded-2xl p-4 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#5E5A52]">Product Clarity</span>
          <p className="text-2xl font-black text-[#7E22CE] mt-1">{stats?.product_explained_yes_pct ?? 0}%</p>
        </div>
        <div className="bg-white border border-[#E4DFD4] rounded-2xl p-4 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#5E5A52]">Will Recommend</span>
          <p className="text-2xl font-black text-[#21845F] mt-1">{stats?.will_recommend_yes_pct ?? 0}%</p>
        </div>
        <div className="bg-white border border-[#E4DFD4] rounded-2xl p-4 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#5E5A52]">12h Queue</span>
          <p className="text-sm font-black text-[#1D1D1B] mt-2">
            <span className="text-amber-600">{stats?.pending_scheduled_links ?? 0} Pending</span> •{' '}
            <span className="text-[#21845F]">{stats?.sent_links ?? 0} Sent</span>
          </p>
        </div>
      </div>
      ) : (
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white border border-[#E4DFD4] rounded-2xl p-4 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#5E5A52]">Total Customers</span>
          <p className="text-2xl font-black text-[#1D1D1B] mt-1">{links.length}</p>
        </div>
        <div className="bg-[#E8F4EE] border border-[#C5E3D5] rounded-2xl p-4 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#21845F]">Feedback Filled</span>
          <p className="text-2xl font-black text-[#21845F] mt-1">{links.filter((l) => l.is_submitted).length}</p>
        </div>
        <div className="bg-[#FEE2E2] border border-[#FECACA] rounded-2xl p-4 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#DC2626]">Not Filled</span>
          <p className="text-2xl font-black text-[#DC2626] mt-1">{links.filter((l) => !l.is_submitted).length}</p>
        </div>
        <div className="bg-white border border-[#E4DFD4] rounded-2xl p-4 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#5E5A52]">12h Queue</span>
          <p className="text-sm font-black text-[#1D1D1B] mt-2">
            <span className="text-amber-600">{stats?.pending_scheduled_links ?? 0} Pending</span> •{' '}
            <span className="text-[#21845F]">{stats?.sent_links ?? 0} Sent</span>
          </p>
        </div>
      </div>
      )}

      {/* Tabs & Filters */}
      <div className="bg-white border border-[#E4DFD4] rounded-2xl sm:rounded-3xl p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 border-b border-[#EBE6DC] pb-4">
          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && (
              <button
                type="button"
                onClick={() => setActiveTab('responses')}
                className={`px-3 sm:px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
                  activeTab === 'responses'
                    ? 'bg-[#7E22CE] text-white shadow-xs'
                    : 'bg-[#FAF8F3] text-[#5E5A52] hover:bg-[#FAF5FF]'
                }`}
              >
                <ClipboardList className="w-3.5 h-3.5" />
                <span>Filled Feedbacks ({responses.length})</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveTab('links')}
              className={`px-3 sm:px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
                activeTab === 'links'
                  ? 'bg-[#7E22CE] text-white shadow-xs'
                  : 'bg-[#FAF8F3] text-[#5E5A52] hover:bg-[#FAF5FF]'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>{isAdmin ? `12h Scheduled & Sent Links (${links.length})` : `Customer Feedback Status (${links.length})`}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap items-center gap-2">
            <div className="relative sm:col-span-2 lg:w-56">
              <Search className="w-3.5 h-3.5 text-[#8A8479] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search customer, staff, phone..."
                className="w-full pl-8 pr-3 py-2 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3] text-xs font-semibold text-[#1D1D1B] focus:outline-none focus:border-[#7E22CE]"
              />
            </div>

            <div className="flex items-center gap-1.5 sm:col-span-2 lg:col-span-1">
              <Calendar className="w-3.5 h-3.5 text-[#8A8479] shrink-0" />
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="w-full lg:w-auto px-2.5 py-1.5 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3] text-xs font-semibold text-[#1D1D1B]"
                title="From Date"
              />
              <span className="text-[11px] text-[#8A8479] font-bold">to</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="w-full lg:w-auto px-2.5 py-1.5 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3] text-xs font-semibold text-[#1D1D1B]"
                title="To Date"
              />
            </div>

            {(fromDate || toDate || searchTerm || ratingFilter !== 'all' || recommendFilter !== 'all' || branchFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setFromDate('');
                  setToDate('');
                  setSearchTerm('');
                  setRatingFilter('all');
                  setRecommendFilter('all');
                  setBranchFilter('all');
                  setLinkStatusFilter('all');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[#E4DFD4] bg-white text-xs font-bold text-[#5E5A52] hover:text-[#DC2626] cursor-pointer"
              >
                <X className="w-3 h-3" />
                <span>Clear</span>
              </button>
            )}

            {isAdmin && activeTab === 'responses' && (
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#21845F] hover:bg-[#19684A] text-white text-xs font-bold cursor-pointer shadow-2xs"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{selectedIds.size > 0 ? `Export (${selectedIds.size})` : 'Export CSV'}</span>
              </button>
            )}

            {isAdminOrHr && (
              <select
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3] text-xs font-bold text-[#1D1D1B] cursor-pointer"
              >
                <option value="all">All Branches</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            )}

            {activeTab === 'responses' ? (
              <>
                <select
                  value={ratingFilter}
                  onChange={(e) => setRatingFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3] text-xs font-bold text-[#1D1D1B] cursor-pointer"
                >
                  <option value="all">All Ratings</option>
                  {[5, 4, 3, 2, 1].map((r) => (
                    <option key={r} value={r}>
                      {r} Stars
                    </option>
                  ))}
                </select>
                <select
                  value={recommendFilter}
                  onChange={(e) => setRecommendFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3] text-xs font-bold text-[#1D1D1B] cursor-pointer"
                >
                  <option value="all">Recommend: All</option>
                  <option value="Yes">Recommend: Yes</option>
                  <option value="No">Recommend: No</option>
                </select>
              </>
            ) : (
              <select
                value={linkStatusFilter}
                onChange={(e) => setLinkStatusFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3] text-xs font-bold text-[#1D1D1B] cursor-pointer"
              >
                <option value="all">All Link Statuses</option>
                <option value="PENDING">Pending (12h Queue)</option>
                <option value="SENT">Sent</option>
                <option value="FAILED">Failed</option>
              </select>
            )}
          </div>
        </div>

        {isLoading ? (
          <LoadingSpinner message="Loading feedback records..." />
        ) : isAdmin && activeTab === 'responses' ? (
          responses.length === 0 ? (
            <EmptyState
              title="No feedback responses yet"
              description="Submitted customer feedback form responses will appear here."
            />
          ) : (
            <>
            {/* Mobile / Tablet Card View for Responses */}
            <div className="md:hidden divide-y divide-[#EBE6DC]">
              {responses.map((r) => (
                <div key={r.id} className="p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(r.id)}
                        onChange={() => toggleSelectRow(r.id)}
                        className="mt-1 rounded border-[#D4D4D8] cursor-pointer shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="font-bold text-sm text-[#1D1D1B] truncate">{r.customer_name}</p>
                        <p className="text-[11px] font-mono text-[#8A8479]">
                          {r.whatsapp_number || r.phone_number || '—'}
                        </p>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-xs font-black shrink-0">
                      {r.overall_rating}/5 <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FAF8F3] border border-[#E4DFD4] font-bold">
                      <Building2 className="w-3 h-3 text-[#7E22CE]" />
                      {r.branch_name || 'Showroom'}
                    </span>
                    {r.staff_name && (
                      <span className="px-2 py-0.5 rounded-full bg-[#F3E8FF] text-[#7E22CE] font-bold">
                        Staff: {r.staff_name}
                      </span>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded-full font-bold ${
                        r.will_recommend === 'Yes' ? 'bg-[#E8F4EE] text-[#21845F]' : 'bg-[#FEE2E2] text-[#DC2626]'
                      }`}
                    >
                      Recommend: {r.will_recommend}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[10px] font-mono text-[#8A8479]">
                      {new Date(r.submitted_at).toLocaleDateString('en-IN')}
                    </span>
                    <button
                      type="button"
                      onClick={() => setViewingResponse(r)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#FAF8F3] hover:bg-[#F3E8FF] border border-[#E4DFD4] text-[#7E22CE] text-xs font-bold cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>View Details</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table View for Responses */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[960px] text-left text-xs border-collapse">
                <thead className="bg-[#FAF8F3] border-b border-[#E4DFD4] text-[#5E5A52] uppercase font-bold text-[10px]">
                  <tr>
                    <th className="px-3 py-3 w-8">
                      <input
                        type="checkbox"
                        checked={responses.length > 0 && selectedIds.size === responses.length}
                        onChange={toggleSelectAll}
                        className="rounded border-[#D4D4D8] cursor-pointer"
                        title="Select all"
                      />
                    </th>
                    <th className="px-3 py-3">Date</th>
                    <th className="px-3 py-3">Customer</th>
                    <th className="px-3 py-3">Branch</th>
                    <th className="px-3 py-3">1. Staff Name</th>
                    <th className="px-3 py-3">2. Support</th>
                    <th className="px-3 py-3">3. Explained</th>
                    <th className="px-3 py-3">4. Source</th>
                    <th className="px-3 py-3">5. Rating</th>
                    <th className="px-3 py-3">6. Recommend</th>
                    <th className="px-3 py-3">7. Suggestions</th>
                    <th className="px-3 py-3 text-right">View</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EBE6DC] font-medium">
                  {responses.map((r) => (
                    <tr key={r.id} className="hover:bg-[#FAF5FF] transition-colors">
                      <td className="px-3 py-3">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(r.id)}
                          onChange={() => toggleSelectRow(r.id)}
                          className="rounded border-[#D4D4D8] cursor-pointer"
                        />
                      </td>
                      <td className="px-3 py-3 font-mono text-[11px] text-[#5E5A52] whitespace-nowrap">
                        {new Date(r.submitted_at).toLocaleString()}
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-bold text-[#1D1D1B]">{r.customer_name}</div>
                        <div className="text-[10px] font-mono text-[#8A8479]">
                          {r.whatsapp_number || r.phone_number || '—'}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FAF8F3] border border-[#E4DFD4] text-[10px] font-bold">
                          <Building2 className="w-3 h-3 text-[#7E22CE]" />
                          {r.branch_name || 'Showroom'}
                        </span>
                      </td>
                      <td className="px-3 py-3 font-bold text-[#7E22CE]">{r.staff_name || '—'}</td>
                      <td className="px-3 py-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            r.staff_supported === 'Yes'
                              ? 'bg-[#E8F4EE] text-[#21845F]'
                              : 'bg-[#FEE2E2] text-[#DC2626]'
                          }`}
                        >
                          {r.staff_supported}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            r.product_explained === 'Yes'
                              ? 'bg-[#E8F4EE] text-[#21845F]'
                              : 'bg-[#FEE2E2] text-[#DC2626]'
                          }`}
                        >
                          {r.product_explained}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-[#1D1D1B] font-semibold">{r.how_did_you_know}</td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 font-black">
                          {r.overall_rating}/5 <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            r.will_recommend === 'Yes'
                              ? 'bg-[#E8F4EE] text-[#21845F]'
                              : 'bg-[#FEE2E2] text-[#DC2626]'
                          }`}
                        >
                          <ThumbsUp className="w-3 h-3" />
                          {r.will_recommend}
                        </span>
                      </td>
                      <td className="px-3 py-3 max-w-xs text-[#5E5A52]">
                        {r.suggestions ? (
                          <span className="inline-flex items-start gap-1">
                            <MessageSquare className="w-3 h-3 text-[#8A8479] shrink-0 mt-0.5" />
                            <span className="truncate max-w-[160px]">{r.suggestions}</span>
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setViewingResponse(r)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#FAF8F3] hover:bg-[#F3E8FF] border border-[#E4DFD4] hover:border-[#D8B4FE] text-[#7E22CE] text-[11px] font-bold cursor-pointer transition-colors"
                          title="View Full Feedback"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>View</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            </>
          )
        ) : links.length === 0 ? (
          <EmptyState
            title="No scheduled feedback links yet"
            description="Unique customer feedback links are generated when managers approve customer logs with WhatsApp enabled."
          />
        ) : (
          <>
          {/* Mobile / Tablet Card View for Links */}
          <div className="md:hidden divide-y divide-[#EBE6DC]">
            {links.map((lk) => (
              <div key={lk.id} className="p-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-sm text-[#1D1D1B] truncate">{lk.customer_name}</p>
                    <p className="text-[11px] font-mono text-[#8A8479]">
                      {lk.whatsapp_number || lk.phone_number || '—'}
                    </p>
                  </div>
                  {lk.is_submitted ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#E8F4EE] text-[#21845F] border border-[#C5E3D5] text-[10px] font-bold shrink-0">
                      <CheckCircle2 className="w-3 h-3" /> Filled
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#FEE2E2] text-[#DC2626] border border-[#FECACA] text-[10px] font-bold shrink-0">
                      <XCircle className="w-3 h-3" /> Not Filled
                    </span>
                  )}
                </div>

                {isAdmin && (
                  <p className="text-[11px] text-[#5E5A52]">
                    <span className="font-bold text-[#7E22CE]">{lk.staff_name || 'Staff'}</span> • {lk.branch_name || 'Showroom'}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  {lk.feedback_whatsapp_status === 'SENT' ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#E8F4EE] text-[#21845F] text-[10px] font-bold">
                      <CheckCircle2 className="w-3 h-3" /> WhatsApp Sent
                    </span>
                  ) : lk.feedback_whatsapp_status === 'FAILED' ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FEE2E2] text-[#DC2626] text-[10px] font-bold">
                      <XCircle className="w-3 h-3" /> Failed
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-bold">
                      <Clock className="w-3 h-3" /> Pending 12h
                    </span>
                  )}

                  {isAdmin && (
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleCopyLink(lk.feedback_url)}
                        className="p-1.5 rounded-lg bg-[#FAF8F3] border border-[#E4DFD4] text-[#5E5A52] hover:text-[#7E22CE] cursor-pointer"
                        title="Copy unique feedback link"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <a
                        href={`/feedback/${lk.token}`}
                        target="_blank"
                        rel="noreferrer"
                        className="p-1.5 rounded-lg bg-[#FAF8F3] border border-[#E4DFD4] text-[#5E5A52] hover:text-[#7E22CE]"
                        title="Open feedback form"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                      {!lk.is_submitted && (
                        <button
                          type="button"
                          disabled={sendingLinkId === lk.id}
                          onClick={() => handleSendNow(lk.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#7E22CE] hover:bg-[#6B21A8] disabled:opacity-50 text-white text-[10px] font-bold cursor-pointer"
                        >
                          <Send className="w-3 h-3" />
                          <span>{sendingLinkId === lk.id ? 'Sending...' : 'Send Now'}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table View for Links */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#FAF8F3] border-b border-[#E4DFD4] text-[#5E5A52] uppercase font-bold text-[10px]">
                <tr>
                  <th className="px-3 py-3">Customer</th>
                  {isAdmin && <th className="px-3 py-3">Branch & Staff</th>}
                  {isAdmin && <th className="px-3 py-3">Scheduled (12h)</th>}
                  <th className="px-3 py-3">WhatsApp Status</th>
                  <th className="px-3 py-3">Form Status</th>
                  {isAdmin && <th className="px-3 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EBE6DC] font-medium">
                {links.map((lk) => (
                  <tr key={lk.id} className="hover:bg-[#FAF5FF] transition-colors">
                    <td className="px-3 py-3">
                      <div className="font-bold text-[#1D1D1B]">{lk.customer_name}</div>
                      <div className="text-[10px] font-mono text-[#8A8479]">
                        {lk.whatsapp_number || lk.phone_number || '—'}
                      </div>
                    </td>
                    {isAdmin && (
                      <td className="px-3 py-3">
                        <div className="font-bold text-[#7E22CE]">{lk.staff_name || 'Staff'}</div>
                        <div className="text-[10px] text-[#5E5A52]">{lk.branch_name || 'Showroom'}</div>
                      </td>
                    )}
                    {isAdmin && (
                      <td className="px-3 py-3 font-mono text-[11px] text-[#5E5A52]">
                        {lk.scheduled_send_at ? new Date(lk.scheduled_send_at).toLocaleString() : '—'}
                      </td>
                    )}
                    <td className="px-3 py-3">
                      {lk.feedback_whatsapp_status === 'SENT' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#E8F4EE] text-[#21845F] text-[10px] font-bold">
                          <CheckCircle2 className="w-3 h-3" /> Sent
                        </span>
                      ) : lk.feedback_whatsapp_status === 'FAILED' ? (
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FEE2E2] text-[#DC2626] text-[10px] font-bold"
                          title={lk.feedback_whatsapp_error || 'Failed'}
                        >
                          <XCircle className="w-3 h-3" /> Failed
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-bold">
                          <Clock className="w-3 h-3" /> Pending 12h
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      {lk.is_submitted ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#E8F4EE] text-[#21845F] border border-[#C5E3D5] text-[10px] font-bold">
                          <CheckCircle2 className="w-3 h-3" /> Filled
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#FEE2E2] text-[#DC2626] border border-[#FECACA] text-[10px] font-bold">
                          <XCircle className="w-3 h-3" /> Not Filled
                        </span>
                      )}
                    </td>
                    {isAdmin && (
                      <td className="px-3 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleCopyLink(lk.feedback_url)}
                            className="p-1.5 rounded-lg bg-[#FAF8F3] hover:bg-[#F3E8FF] border border-[#E4DFD4] text-[#5E5A52] hover:text-[#7E22CE] cursor-pointer"
                            title="Copy unique feedback link"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <a
                            href={`/feedback/${lk.token}`}
                            target="_blank"
                            rel="noreferrer"
                            className="p-1.5 rounded-lg bg-[#FAF8F3] hover:bg-[#F3E8FF] border border-[#E4DFD4] text-[#5E5A52] hover:text-[#7E22CE]"
                            title="Open feedback form"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                          {!lk.is_submitted && (
                            <button
                              type="button"
                              disabled={sendingLinkId === lk.id}
                              onClick={() => handleSendNow(lk.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#7E22CE] hover:bg-[#6B21A8] disabled:opacity-50 text-white text-[10px] font-bold cursor-pointer"
                            >
                              <Send className="w-3 h-3" />
                              <span>{sendingLinkId === lk.id ? 'Sending...' : 'Send Now'}</span>
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>

      {/* View Full Feedback Modal (Super Admin Only) */}
      {isAdmin && viewingResponse && (
        <Modal
          isOpen={true}
          onClose={() => setViewingResponse(null)}
          title={`Customer Feedback — ${viewingResponse.customer_name}`}
        >
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#FAF8F3] p-3.5 rounded-2xl border border-[#E4DFD4]">
              <div>
                <span className="text-[10px] font-bold uppercase text-[#8A8479]">Customer</span>
                <p className="font-extrabold text-[#1D1D1B] mt-0.5">{viewingResponse.customer_name}</p>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase text-[#8A8479]">Phone / WhatsApp</span>
                <p className="font-mono font-bold text-[#1D1D1B] mt-0.5">
                  {viewingResponse.whatsapp_number || viewingResponse.phone_number || '—'}
                </p>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase text-[#8A8479]">Branch</span>
                <p className="font-bold text-[#7E22CE] mt-0.5">{viewingResponse.branch_name || 'Showroom'}</p>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase text-[#8A8479]">Submitted On</span>
                <p className="font-mono text-[#5E5A52] mt-0.5">
                  {new Date(viewingResponse.submitted_at).toLocaleString('en-IN')}
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="p-3 rounded-xl border border-[#E4DFD4] bg-white flex items-center justify-between">
                <span className="font-bold text-[#5E5A52]">1. Staff Name</span>
                <span className="font-extrabold text-[#1D1D1B]">{viewingResponse.staff_name || '—'}</span>
              </div>
              <div className="p-3 rounded-xl border border-[#E4DFD4] bg-white flex items-center justify-between">
                <span className="font-bold text-[#5E5A52]">2. Does the staff support you?</span>
                <span className={`px-2.5 py-0.5 rounded-full font-bold ${viewingResponse.staff_supported === 'Yes' ? 'bg-[#E8F4EE] text-[#21845F]' : 'bg-[#FEE2E2] text-[#DC2626]'}`}>
                  {viewingResponse.staff_supported}
                </span>
              </div>
              <div className="p-3 rounded-xl border border-[#E4DFD4] bg-white flex items-center justify-between">
                <span className="font-bold text-[#5E5A52]">3. Staff explained product & cleared doubts?</span>
                <span className={`px-2.5 py-0.5 rounded-full font-bold ${viewingResponse.product_explained === 'Yes' ? 'bg-[#E8F4EE] text-[#21845F]' : 'bg-[#FEE2E2] text-[#DC2626]'}`}>
                  {viewingResponse.product_explained}
                </span>
              </div>
              <div className="p-3 rounded-xl border border-[#E4DFD4] bg-white flex items-center justify-between">
                <span className="font-bold text-[#5E5A52]">4. How did you know about us?</span>
                <span className="font-bold text-[#1D1D1B]">{viewingResponse.how_did_you_know}</span>
              </div>
              <div className="p-3 rounded-xl border border-[#E4DFD4] bg-white flex items-center justify-between">
                <span className="font-bold text-[#5E5A52]">5. Overall rating</span>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 font-black">
                  {viewingResponse.overall_rating} / 5 <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                </span>
              </div>
              <div className="p-3 rounded-xl border border-[#E4DFD4] bg-white flex items-center justify-between">
                <span className="font-bold text-[#5E5A52]">6. Will recommend to friends & relatives?</span>
                <span className={`px-2.5 py-0.5 rounded-full font-bold ${viewingResponse.will_recommend === 'Yes' ? 'bg-[#E8F4EE] text-[#21845F]' : 'bg-[#FEE2E2] text-[#DC2626]'}`}>
                  {viewingResponse.will_recommend}
                </span>
              </div>
              <div className="p-3 rounded-xl border border-[#E4DFD4] bg-white space-y-1">
                <span className="font-bold text-[#5E5A52] block">7. Any Suggestions?</span>
                <p className="text-[#1D1D1B] bg-[#FAF8F3] p-2.5 rounded-lg border border-[#EBE6DC]">
                  {viewingResponse.suggestions || 'No suggestions provided.'}
                </p>
              </div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
