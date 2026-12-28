import React, { useEffect, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Clock,
  Eye,
  Filter,
  IndianRupee,
  RefreshCw,
  Search,
  Sparkles,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import api from '../../../api/client';
import { useToast } from '../../../context/ToastContext';
import { Branch } from '../../../types';
import { SCHEMES, MEMBER_TYPES } from '../../../constants/schemes';
import { LoadingSpinner } from '../ui/LoadingSpinner';
import { EmptyState } from '../ui/EmptyState';

interface SchemeManagementEntry {
  id: number;
  activity_id?: number | null;
  source_type?: string;
  record_date?: string | null;
  branch_id: number;
  branch_name: string;
  employee_id: number;
  employee_name: string;
  employee_code: string;
  customer_name: string;
  phone_number: string;
  whatsapp_number: string;
  scheme_name: string;
  member_type: string;
  group_code: string;
  reg_no: string;
  no_of_instalments?: string;
  amount: number;
  total_amount: number;
  gold_rate?: string;
  gold_weight?: string;
  pur_date?: string;
  pur_no?: string;
  payment_mode?: string;
  father_spouse_name?: string;
  door_no?: string;
  street_details?: string;
  area?: string;
  city?: string;
  state?: string;
  country?: string;
  pincode?: string;
  mobile_2?: string;
  email_id?: string;
  pan_no?: string;
  need_sms_1?: boolean;
  need_sms_2?: boolean;
  need_email?: boolean;
  neft?: boolean;
  introducer_id?: string;
  introducer_name?: string;
  home_collect?: string;
  kyc?: string;
  scheme_reminder_date?: string | null;
  notes?: string;
  scheme_points: number;
  status: string;
  approval_status: string;
  reviewed_by_name?: string | null;
  whatsapp_sent?: boolean;
  whatsapp_status?: string;
}

interface SchemeManagementPageProps {
  portalRole: 'MANAGER' | 'HR' | 'ADMIN';
}

export const SchemeManagementPage: React.FC<SchemeManagementPageProps> = ({ portalRole }) => {
  const { success, error: toastError } = useToast();

  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchId, setBranchId] = useState<string>('all');
  const [schemeName, setSchemeName] = useState<string>('all');
  const [groupCode, setGroupCode] = useState<string>('all');
  const [memberType, setMemberType] = useState<string>('all');
  const [approvalStatus, setApprovalStatus] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<string>('all');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [search, setSearch] = useState<string>('');
  const [showFilters, setShowFilters] = useState<boolean>(true);

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [summary, setSummary] = useState<any>({});
  const [groupCodes, setGroupCodes] = useState<string[]>([]);
  const [entries, setEntries] = useState<SchemeManagementEntry[]>([]);
  const [viewing, setViewing] = useState<SchemeManagementEntry | null>(null);
  const [actionBusyId, setActionBusyId] = useState<number | null>(null);

  useEffect(() => {
    if (portalRole !== 'MANAGER') {
      api
        .get<Branch[]>('/api/v1/auth/branches')
        .then((r) => setBranches(r.data || []))
        .catch(() => {});
    }
  }, [portalRole]);

  const endpoint =
    portalRole === 'MANAGER'
      ? '/api/v1/customers/scheme-management'
      : portalRole === 'HR'
      ? '/api/v1/hr/scheme-management'
      : '/api/v1/admin/scheme-management';

  const fetchData = async () => {
    try {
      setIsLoading(true);
      const params: Record<string, any> = {};
      if (portalRole !== 'MANAGER' && branchId !== 'all') {
        params.branch_id = parseInt(branchId, 10);
      }
      if (schemeName !== 'all') params.scheme_name = schemeName;
      if (groupCode !== 'all') params.group_code = groupCode;
      if (memberType !== 'all') params.member_type = memberType;
      if (approvalStatus !== 'all') params.approval_status = approvalStatus;
      if (dateFilter && dateFilter !== 'all' && dateFilter !== 'custom') {
        params.date_filter = dateFilter;
      }
      if (dateFilter === 'custom') {
        if (fromDate) params.from_date = fromDate;
        if (toDate) params.to_date = toDate;
      }
      if (search.trim()) params.search = search.trim();

      const res = await api.get<any>(endpoint, { params });
      setSummary(res.data?.summary || {});
      setGroupCodes(res.data?.group_codes || []);
      setEntries(res.data?.entries || []);
    } catch (err: any) {
      toastError(err?.response?.data?.detail || 'Failed to load scheme management records.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [branchId, schemeName, groupCode, memberType, approvalStatus, dateFilter, fromDate, toDate, search]);

  const handleManagerApproval = async (row: SchemeManagementEntry, action: 'APPROVE' | 'REJECT') => {
    if (!row.activity_id) return;
    try {
      setActionBusyId(row.id);
      await api.post(`/api/v1/customers/${row.activity_id}/review`, {
        action,
      });
      success(`Scheme entry ${action === 'APPROVE' ? 'approved' : 'rejected'} successfully.`);
      if (viewing?.id === row.id) setViewing(null);
      fetchData();
    } catch (err: any) {
      toastError(err?.response?.data?.detail || 'Failed to update approval status.');
    } finally {
      setActionBusyId(null);
    }
  };

  return (
    <div className="px-4 sm:px-6 lg:px-8 py-5 space-y-6 pb-16 max-w-[1600px] mx-auto">
      {/* Header */}
      <div className="bg-black text-white rounded-2xl border border-[#2A2A27] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 shadow-sm">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#1C1B18] border border-[#3A352A] text-[#F5C563] text-[11px] font-bold mb-2">
            <Award className="w-3.5 h-3.5" />
            <span>Scheme Management</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
            Jewellery Schemes &amp; Member Ledger
          </h1>
          <p className="text-xs text-[#B6B1A7] mt-1">
            Employee-entered schemes (Nidhi, Dream, Ambari), customer details, group codes, and staff reward points.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowFilters((p) => !p)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1C1B18] hover:bg-[#2A2822] text-white border border-[#3A352A] text-xs font-bold cursor-pointer"
          >
            <Filter className="w-3.5 h-3.5 text-[#F5C563]" />
            <span>{showFilters ? 'Hide Filters' : 'Show Filters'}</span>
          </button>
          <button
            type="button"
            onClick={fetchData}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0F766E] hover:bg-[#0D9488] text-white text-xs font-bold cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white rounded-2xl border border-[#E6E1D6] p-4 shadow-2xs">
          <p className="text-[11px] font-bold text-[#6B665D] uppercase">Total Schemes</p>
          <p className="text-2xl font-extrabold text-[#1D1D1B] mt-1">
            {summary.total_schemes ?? 0}
          </p>
          <p className="text-[11px] text-[#8A8479] mt-1">
            Nidhi: {summary.nidhi_count ?? 0} • Dream: {summary.dream_count ?? 0} • Ambari: {summary.ambari_count ?? 0}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-[#E6E1D6] p-4 shadow-2xs">
          <p className="text-[11px] font-bold text-[#6B665D] uppercase">Total Amount</p>
          <p className="text-2xl font-extrabold text-[#15803D] mt-1 font-mono">
            ₹{Number(summary.total_amount || 0).toLocaleString('en-IN')}
          </p>
          <p className="text-[11px] text-[#8A8479] mt-1">Combined scheme collections</p>
        </div>

        <div className="bg-white rounded-2xl border border-[#E6E1D6] p-4 shadow-2xs">
          <p className="text-[11px] font-bold text-[#6B665D] uppercase">Staff Points Earned</p>
          <p className="text-2xl font-extrabold text-[#B45309] mt-1 flex items-center gap-1">
            <Sparkles className="w-5 h-5 text-[#F59E0B]" />
            <span>{summary.total_points ?? 0} pts</span>
          </p>
          <p className="text-[11px] text-[#8A8479] mt-1">Dream +5 • Ambari +3 • Nidhi +2</p>
        </div>

        <div className="bg-white rounded-2xl border border-[#E6E1D6] p-4 shadow-2xs">
          <p className="text-[11px] font-bold text-[#6B665D] uppercase">Approvals</p>
          <p className="text-2xl font-extrabold text-[#1D1D1B] mt-1">
            {summary.approved_count ?? 0}{' '}
            <span className="text-xs font-bold text-[#D97706]">
              ({summary.pending_count ?? 0} Pending)
            </span>
          </p>
          <p className="text-[11px] text-[#8A8479] mt-1">Manager verification status</p>
        </div>
      </div>

      {/* Filters */}
      {showFilters && (
        <div className="bg-white rounded-2xl border border-[#E6E1D6] p-4 shadow-2xs space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6 gap-3">
            <div className="relative sm:col-span-2 lg:col-span-2">
              <Search className="w-3.5 h-3.5 text-[#8A8479] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search customer, mobile, reg no, group, staff..."
                className="w-full text-xs input-luxury-beige rounded-xl pl-8 pr-3 py-2 bg-[#FAF8F3]"
              />
            </div>

            {portalRole !== 'MANAGER' && (
              <select
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                className="text-xs font-semibold select-luxury-slate rounded-xl px-3 py-2 bg-white cursor-pointer"
              >
                <option value="all">All Showrooms</option>
                {branches.map((b) => (
                  <option key={b.id} value={String(b.id)}>
                    {b.name}
                  </option>
                ))}
              </select>
            )}

            <select
              value={schemeName}
              onChange={(e) => setSchemeName(e.target.value)}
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
              value={groupCode}
              onChange={(e) => setGroupCode(e.target.value)}
              className="text-xs font-semibold select-luxury-slate rounded-xl px-3 py-2 bg-white cursor-pointer"
            >
              <option value="all">All Group IDs / Codes</option>
              {groupCodes.map((gc) => (
                <option key={gc} value={gc}>
                  {gc}
                </option>
              ))}
            </select>

            <select
              value={memberType}
              onChange={(e) => setMemberType(e.target.value)}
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
              value={approvalStatus}
              onChange={(e) => setApprovalStatus(e.target.value)}
              className="text-xs font-semibold select-luxury-slate rounded-xl px-3 py-2 bg-white cursor-pointer"
            >
              <option value="all">All Approvals</option>
              <option value="PENDING">Pending</option>
              <option value="APPROVED">Approved</option>
              <option value="REJECTED">Rejected</option>
            </select>

            <select
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="text-xs font-semibold select-luxury-slate rounded-xl px-3 py-2 bg-white cursor-pointer"
            >
              <option value="all">All Time</option>
              <option value="today">Today</option>
              <option value="yesterday">Yesterday</option>
              <option value="week">This Week</option>
              <option value="month">This Month</option>
              <option value="custom">Custom Range</option>
            </select>
          </div>

          {dateFilter === 'custom' && (
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-bold text-[#5E5A52]">From:</span>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="text-xs input-luxury-beige rounded-xl px-3 py-1.5"
                />
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="font-bold text-[#5E5A52]">To:</span>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="text-xs input-luxury-beige rounded-xl px-3 py-1.5"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Table / Responsive List */}
      <div className="bg-white rounded-2xl border border-[#E6E1D6] overflow-hidden shadow-xs">
        {isLoading ? (
          <div className="py-16 flex justify-center">
            <LoadingSpinner />
          </div>
        ) : entries.length === 0 ? (
          <div className="py-12">
            <EmptyState
              title="No scheme entries found"
              description="Try adjusting your Scheme, Group ID, Member Type, or Date filters."
            />
          </div>
        ) : (
          <>
            {/* Mobile Card View */}
            <div className="md:hidden divide-y divide-[#F0ECE1]">
              {entries.map((row) => {
                const appStat = (row.approval_status || 'PENDING').toUpperCase();
                return (
                  <div key={`m-${row.source_type}-${row.id}`} className="p-4 space-y-2.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold text-sm text-[#1D1D1B] truncate">{row.customer_name}</p>
                        <p className="text-[11px] font-mono text-[#6B665D]">
                          {row.phone_number || 'No mobile'} • {row.record_date || '—'}
                        </p>
                      </div>
                      <span className="font-mono font-extrabold text-sm text-[#15803D] shrink-0">
                        ₹{Number(row.total_amount || row.amount || 0).toLocaleString('en-IN')}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A]">
                        {row.scheme_name}
                      </span>
                      <span className="text-[11px] font-mono text-[#5E5A52]">
                        {row.group_code ? `Grp: ${row.group_code}` : ''}
                        {row.reg_no ? ` • Reg: ${row.reg_no}` : ''}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="text-[#5E5A52]">
                        Staff: <strong className="text-[#1D1D1B]">{row.employee_name}</strong> ({row.branch_name})
                      </span>
                      <span className="font-bold">
                        {appStat === 'APPROVED' ? (
                          <span className="text-[#15803D]">Approved (+{row.scheme_points} pts)</span>
                        ) : appStat === 'REJECTED' ? (
                          <span className="text-[#DC2626]">Rejected (0 pts)</span>
                        ) : (
                          <span className="text-[#D97706]">Pending (0 pts)</span>
                        )}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setViewing(row)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#FAF8F3] hover:bg-[#EFECE3] border border-[#D6D0C4] text-[11px] font-bold text-[#1D1D1B] cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>View</span>
                      </button>
                      {portalRole === 'MANAGER' && appStat === 'PENDING' && row.activity_id && (
                        <>
                          <button
                            type="button"
                            disabled={actionBusyId === row.id}
                            onClick={() => handleManagerApproval(row, 'APPROVE')}
                            className="px-3 py-1.5 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={actionBusyId === row.id}
                            onClick={() => handleManagerApproval(row, 'REJECT')}
                            className="px-3 py-1.5 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                          >
                            Reject
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table View */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-black text-white text-[11px] font-bold uppercase tracking-wider">
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Employee &amp; Points</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Scheme &amp; Group</th>
                  <th className="px-4 py-3">Amount &amp; Mode</th>
                  <th className="px-4 py-3">Approval</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0ECE1] text-xs">
                {entries.map((row) => {
                  const appStat = (row.approval_status || 'PENDING').toUpperCase();
                  return (
                    <tr key={`${row.source_type}-${row.id}`} className="hover:bg-[#FAF8F5]">
                      <td className="px-4 py-3 whitespace-nowrap font-mono text-[11px] text-[#5E5A52]">
                        {row.record_date || '—'}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-[#1D1D1B] flex items-center gap-1.5">
                          <UserCheck className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                          <span>{row.employee_name}</span>
                        </div>
                        <div className="text-[11px] text-[#6B665D] flex flex-wrap items-center gap-1.5 mt-0.5">
                          <span className="font-mono">{row.employee_code}</span>
                          <span>• {row.branch_name}</span>
                          {appStat === 'APPROVED' ? (
                            <span className="px-1.5 py-0.5 rounded-full bg-[#ECFDF5] text-[#047857] font-bold text-[10px]">
                              +{row.scheme_points} pts
                            </span>
                          ) : appStat === 'REJECTED' ? (
                            <span className="px-1.5 py-0.5 rounded-full bg-[#FEF2F2] text-[#DC2626] font-bold text-[10px]">
                              0 pts
                            </span>
                          ) : (
                            <span className="px-1.5 py-0.5 rounded-full bg-[#FFFBEB] text-[#B45309] font-bold text-[10px]">
                              0 pts (Pending)
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-bold text-[#1D1D1B]">{row.customer_name}</p>
                        <p className="text-[11px] text-[#6B665D] font-mono">
                          {row.phone_number || 'No mobile'}
                        </p>
                        {(row.area || row.city) && (
                          <p className="text-[10.5px] text-[#8A8479]">
                            {[row.area, row.city].filter(Boolean).join(', ')}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A]">
                          {row.scheme_name}
                        </span>
                        <div className="text-[11px] text-[#5E5A52] mt-1 font-mono">
                          {row.group_code ? `Grp: ${row.group_code}` : 'Grp: —'}
                          {row.reg_no ? ` • Reg: ${row.reg_no}` : ''}
                          {` • ${row.member_type || 'New'}`}
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-mono font-bold text-[#15803D] flex items-center gap-0.5">
                          <IndianRupee className="w-3 h-3" />
                          <span>{Number(row.total_amount || row.amount || 0).toLocaleString('en-IN')}</span>
                        </div>
                        <div className="text-[10.5px] text-[#6B665D]">
                          {row.payment_mode || 'Cash'}
                          {row.gold_weight ? ` • ${row.gold_weight}g` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {appStat === 'APPROVED' ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#15803D]">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Approved
                          </span>
                        ) : appStat === 'REJECTED' ? (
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
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setViewing(row)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FAF8F3] hover:bg-[#EFECE3] border border-[#D6D0C4] text-[11px] font-bold text-[#1D1D1B] cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View</span>
                          </button>
                          {portalRole === 'MANAGER' && appStat === 'PENDING' && row.activity_id && (
                            <>
                              <button
                                type="button"
                                disabled={actionBusyId === row.id}
                                onClick={() => handleManagerApproval(row, 'APPROVE')}
                                className="px-2.5 py-1.5 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                disabled={actionBusyId === row.id}
                                onClick={() => handleManagerApproval(row, 'REJECT')}
                                className="px-2.5 py-1.5 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                              >
                                Reject
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>

      {/* View Full Scheme Details Modal */}
      {viewing && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E6E1D6] max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-xl">
            <div className="px-5 py-4 border-b border-[#E6E1D6] bg-black text-white flex items-center justify-between sticky top-0">
              <div>
                <h3 className="text-sm font-bold">{viewing.scheme_name}</h3>
                <p className="text-[11px] text-[#B6B1A7]">
                  {viewing.customer_name} • Staff: {viewing.employee_name} ({viewing.employee_code})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewing(null)}
                className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div><span className="font-bold text-[#6B665D]">Branch:</span> {viewing.branch_name}</div>
              <div><span className="font-bold text-[#6B665D]">Date:</span> {viewing.record_date || '—'}</div>
              <div><span className="font-bold text-[#6B665D]">Member Type:</span> {viewing.member_type || 'New'}</div>
              <div><span className="font-bold text-[#6B665D]">Group Code / Reg No:</span> {viewing.group_code || '—'} / {viewing.reg_no || '—'}</div>
              <div><span className="font-bold text-[#6B665D]">Amount:</span> ₹{Number(viewing.amount || 0).toLocaleString('en-IN')}</div>
              <div><span className="font-bold text-[#6B665D]">Total Paid:</span> ₹{Number(viewing.total_amount || 0).toLocaleString('en-IN')} ({viewing.payment_mode || 'Cash'})</div>
              <div><span className="font-bold text-[#6B665D]">Staff Points:</span> +{viewing.scheme_points} pts</div>
              <div><span className="font-bold text-[#6B665D]">Approval Status:</span> {viewing.approval_status}</div>
              {viewing.no_of_instalments && <div><span className="font-bold text-[#6B665D]">Instalments:</span> {viewing.no_of_instalments}</div>}
              {viewing.gold_rate && <div><span className="font-bold text-[#6B665D]">Gold Rate:</span> ₹{viewing.gold_rate}</div>}
              {viewing.gold_weight && <div><span className="font-bold text-[#6B665D]">Weight:</span> {viewing.gold_weight} g</div>}
              {viewing.pur_date && <div><span className="font-bold text-[#6B665D]">Purchase Date / No:</span> {viewing.pur_date} / {viewing.pur_no || '—'}</div>}
              <div><span className="font-bold text-[#6B665D]">Mobile 1:</span> {viewing.phone_number || '—'}</div>
              {viewing.mobile_2 && <div><span className="font-bold text-[#6B665D]">Mobile 2:</span> {viewing.mobile_2}</div>}
              {viewing.father_spouse_name && <div><span className="font-bold text-[#6B665D]">Father/Spouse/Nominee:</span> {viewing.father_spouse_name}</div>}
              {viewing.email_id && <div><span className="font-bold text-[#6B665D]">Email:</span> {viewing.email_id}</div>}
              {viewing.pan_no && <div><span className="font-bold text-[#6B665D]">PAN No:</span> {viewing.pan_no}</div>}
              <div><span className="font-bold text-[#6B665D]">Home Collect:</span> {viewing.home_collect || 'No'}</div>
              {viewing.kyc && <div><span className="font-bold text-[#6B665D]">KYC:</span> {viewing.kyc}</div>}
              {viewing.scheme_reminder_date && <div><span className="font-bold text-[#6B665D]">Next Due Date:</span> {viewing.scheme_reminder_date}</div>}
              {(viewing.door_no || viewing.street_details || viewing.area || viewing.city) && (
                <div className="sm:col-span-2">
                  <span className="font-bold text-[#6B665D]">Address:</span>{' '}
                  {[viewing.door_no, viewing.street_details, viewing.area, viewing.city, viewing.state, viewing.country, viewing.pincode].filter(Boolean).join(', ')}
                </div>
              )}
              {(viewing.introducer_id || viewing.introducer_name) && (
                <div className="sm:col-span-2">
                  <span className="font-bold text-[#6B665D]">Introducer:</span> {viewing.introducer_id} {viewing.introducer_name}
                </div>
              )}
              {viewing.notes && (
                <div className="sm:col-span-2">
                  <span className="font-bold text-[#6B665D]">Remarks / Notes:</span> {viewing.notes}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
