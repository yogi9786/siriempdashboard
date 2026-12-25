import React, { useEffect, useState } from 'react';
import {
  UserCheck,
  Search,
  Filter,
  Building2,
  Calendar,
  Phone,
  CheckCircle2,
  Clock,
  XCircle,
  Download,
  IndianRupee,
  Gift,
  Heart,
  ArrowUpDown,
  Users,
  Eye,
} from 'lucide-react';
import { CustomerActivity } from '../../../types';
import { LoadingSpinner } from '../../../components/shared/ui/LoadingSpinner';
import { EmptyState } from '../../../components/shared/ui/EmptyState';
import { Button } from '../../../components/shared/ui/Button';
import { CustomerActivityViewModal } from '../../../components/shared/customers/CustomerActivityViewModal';
import { useAdminBranch } from '../../../context/AdminBranchContext';
import { useToast } from '../../../context/ToastContext';
import {
  parseCustomerBreakdown,
  exportCustomerActivitiesToCSV,
} from '../../../utils/customerUtils';
import api from '../../../api/client';
import { SCHEMES } from '../../../constants/schemes';

export const AdminCustomerActivitiesPage: React.FC = () => {
  const { branches, selectedBranchId, setSelectedBranchId } = useAdminBranch();
  const { success: toastSuccess, error: toastError } = useToast();

  const [activities, setActivities] = useState<CustomerActivity[]>([]);
  const [rejectTarget, setRejectTarget] = useState<CustomerActivity | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [isRejecting, setIsRejecting] = useState(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [branchFilter, setBranchFilter] = useState<string>(
    selectedBranchId ? selectedBranchId.toString() : 'all'
  );
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [visitSourceFilter, setVisitSourceFilter] = useState<string>('all');
  const [approvalFilter, setApprovalFilter] = useState<string>('all');
  const [schemeFilter, setSchemeFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<string>('all');
  const [viewingActivity, setViewingActivity] = useState<CustomerActivity | null>(null);
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');

  // Sync with global header branch selector
  useEffect(() => {
    if (selectedBranchId !== null && selectedBranchId !== undefined) {
      setBranchFilter(selectedBranchId.toString());
    } else {
      setBranchFilter('all');
    }
  }, [selectedBranchId]);

  const fetchActivities = async () => {
    try {
      setIsLoading(true);
      const params: Record<string, any> = {};
      if (searchTerm.trim()) params.search = searchTerm.trim();
      if (branchFilter !== 'all') params.branch_id = parseInt(branchFilter);
      if (statusFilter !== 'all') params.status = statusFilter;
      if (visitSourceFilter !== 'all') params.visit_source = visitSourceFilter;
      if (approvalFilter !== 'all') params.approval_status = approvalFilter;
      if (dateFilter && dateFilter !== 'all' && dateFilter !== 'custom') {
        params.date_filter = dateFilter;
      }
      if (fromDate) params.from_date = fromDate;
      if (toDate) params.to_date = toDate;

      const res = await api.get<CustomerActivity[]>('/api/v1/admin/customer-activities', {
        params,
      });
      setActivities(res.data);
    } catch (err) {
      console.error('Failed to load customer activities:', err);
      toastError('Failed to fetch walk-ins and inquiries.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchActivities();
  }, [searchTerm, branchFilter, statusFilter, visitSourceFilter, approvalFilter, schemeFilter, dateFilter, fromDate, toDate]);

  const handleClearFilters = () => {
    setSearchTerm('');
    setBranchFilter('all');
    setStatusFilter('all');
    setVisitSourceFilter('all');
    setApprovalFilter('all');
    setSchemeFilter('all');
    setDateFilter('all');
    setFromDate('');
    setToDate('');
  };

  const hasActiveFilters =
    searchTerm.trim() !== '' ||
    branchFilter !== 'all' ||
    statusFilter !== 'all' ||
    visitSourceFilter !== 'all' ||
    approvalFilter !== 'all' ||
    schemeFilter !== 'all' ||
    dateFilter !== 'all' ||
    fromDate !== '' ||
    toDate !== '';

  const totalFootfall = activities.reduce(
    (sum, a) => sum + (a.customers_count || 0),
    0
  );
  const totalSold = activities.reduce((sum, a) => {
    const items = parseCustomerBreakdown(a.breakdown, a.customers_count || 1, a.status);
    return sum + items.filter((i) => i.status === 'Sold').length;
  }, 0);
  const totalExchange = activities.reduce((sum, a) => {
    const items = parseCustomerBreakdown(a.breakdown, a.customers_count || 1, a.status);
    return sum + items.filter((i) => i.status === 'Exchange').length;
  }, 0);
  const totalInHold = activities.reduce((sum, a) => {
    const items = parseCustomerBreakdown(a.breakdown, a.customers_count || 1, a.status);
    return (
      sum +
      items.filter(
        (i) =>
          i.status === 'In Hold / Follow Up' ||
          i.status === 'In Hold' ||
          i.status === 'Follow Up'
      ).length
    );
  }, 0);
  const totalProductValue = activities.reduce((sum, a) => sum + (a.product_value || 0), 0);

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'Sold':
        return (
          <span className="whitespace-nowrap inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#E8F4EE] text-[#21845F] border border-[#C5E3D5] shrink-0 leading-normal">
            <CheckCircle2 className="w-3 h-3 text-[#21845F]" />
            <span>Sold</span>
          </span>
        );
      case 'Advance Paid':
        return (
          <span className="whitespace-nowrap inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#FEF3C7] text-[#B45309] border border-[#FDE68A] shrink-0 leading-normal">
            <Clock className="w-3 h-3 text-[#B45309]" />
            <span>Advance Paid</span>
          </span>
        );
      case 'Exchange':
        return (
          <span className="whitespace-nowrap inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#EFF6FF] text-[#2563EB] border border-[#BFDBFE] shrink-0 leading-normal">
            <ArrowUpDown className="w-3 h-3 text-[#2563EB]" />
            <span>Exchange</span>
          </span>
        );
      case 'In Hold / Follow Up':
      case 'In Hold':
      case 'Follow Up':
        return (
          <span className="whitespace-nowrap inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#FEF3C7] text-[#D97706] border border-[#FDE68A] shrink-0 leading-normal">
            <Clock className="w-3 h-3 text-[#D97706]" />
            <span>In Hold / Follow Up</span>
          </span>
        );
      case 'Lost':
        return (
          <span className="whitespace-nowrap inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#FEE2E2] text-[#DC2626] border border-[#FECACA] shrink-0 leading-normal">
            <XCircle className="w-3 h-3 text-[#DC2626]" />
            <span>Lost</span>
          </span>
        );
      case 'Window Shopping':
      case 'Walkin':
      default:
        return (
          <span className="whitespace-nowrap inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#F4F4F5] text-[#52525B] border border-[#E4E4E7] shrink-0 leading-normal">
            <Users className="w-3 h-3 text-[#71717A]" />
            <span>Window Shopping</span>
          </span>
        );
    }
  };

  const filteredActivities = activities.filter((a) => {
    if (schemeFilter === 'all') return true;
    const items = parseCustomerBreakdown(a.breakdown, a.customers_count || 1, a.status);
    const hasSch = items.some((i) => i.has_scheme || Boolean(i.scheme_name));
    if (schemeFilter === 'no_scheme') return !hasSch;
    if (schemeFilter === 'has_scheme') return hasSch;
    return items.some((i) => i.scheme_name === schemeFilter);
  });

  return (
    <div className="space-y-7 pb-16">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#EBE6DC] pb-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-[#526F91] bg-[#EDF2F8] px-2.5 py-1 rounded-full border border-[#C6D4E3]">
              Showroom Footfall & Walk-ins
            </span>
            <span className="text-xs text-[#8A8479] font-medium">
              {totalFootfall} Total Customers Attended
            </span>
          </div>
          <h1 className="text-2xl font-extrabold text-[#1D1D1B] tracking-tight mt-1">
            Customer Inquiries & Floor Engagement
          </h1>
          <p className="text-xs text-[#8A8479] font-medium mt-0.5">
            Real-time multi-branch customer inquiry logging, attending sales staff, and closing values
          </p>
        </div>

        <div className="flex items-center gap-2.5 w-full sm:w-auto">
          <Button
            variant="outline"
            onClick={() => exportCustomerActivitiesToCSV(activities, 'Siri_Samruddhi_Admin_Customers')}
            icon={<Download className="w-4 h-4 text-[#21845F]" />}
            className="w-full sm:w-auto justify-center border-[#C5E3D5] text-[#21845F] hover:bg-[#E8F4EE] cursor-pointer"
          >
            Export CSV
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-5 gap-3.5">
        <div className="p-4 rounded-2xl bg-white border border-[#E4DFD4] shadow-xs space-y-1">
          <div className="flex items-center justify-between text-[#8A8479]">
            <span className="text-[11px] font-bold uppercase">Total Customers</span>
            <Users className="w-4 h-4 text-[#7E22CE]" />
          </div>
          <p className="text-xl font-extrabold text-[#1D1D1B]">{totalFootfall}</p>
          <p className="text-[10px] text-[#8A8479]">Multi-branch Footfall</p>
        </div>

        <div className="p-4 rounded-2xl bg-[#E8F4EE] border border-[#C5E3D5] shadow-xs space-y-1">
          <div className="flex items-center justify-between text-[#21845F]">
            <span className="text-[11px] font-bold uppercase">Sold / Closed</span>
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <p className="text-xl font-extrabold text-[#21845F]">{totalSold}</p>
          <p className="text-[10px] text-[#21845F]/80">Deals Closed</p>
        </div>

        <div className="p-4 rounded-2xl bg-[#EFF6FF] border border-[#BFDBFE] shadow-xs space-y-1">
          <div className="flex items-center justify-between text-[#2563EB]">
            <span className="text-[11px] font-bold uppercase">Exchange</span>
            <ArrowUpDown className="w-4 h-4" />
          </div>
          <p className="text-xl font-extrabold text-[#2563EB]">{totalExchange}</p>
          <p className="text-[10px] text-[#2563EB]/80">Gold Exchanges</p>
        </div>

        <div className="p-4 rounded-2xl bg-[#FEF3C7] border border-[#FDE68A] shadow-xs space-y-1">
          <div className="flex items-center justify-between text-[#D97706]">
            <span className="text-[11px] font-bold uppercase">In Hold / Follow Up</span>
            <Clock className="w-4 h-4" />
          </div>
          <p className="text-xl font-extrabold text-[#D97706]">{totalInHold}</p>
          <p className="text-[10px] text-[#D97706]/80">Active Inquiries</p>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-[#E4DFD4] shadow-xs space-y-1 col-span-2 sm:col-span-1">
          <div className="flex items-center justify-between text-[#8A8479]">
            <span className="text-[11px] font-bold uppercase">Product Value</span>
            <IndianRupee className="w-4 h-4 text-[#D97706]" />
          </div>
          <p className="text-xl font-extrabold text-[#1D1D1B] truncate">
            ₹{totalProductValue.toLocaleString('en-IN')}
          </p>
          <p className="text-[10px] text-[#8A8479]">Closed Deals Value</p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="p-4 bg-white border border-[#E4DFD4] rounded-2xl shadow-xs flex flex-col sm:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <Search className="w-4 h-4 text-[#8A8479] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by customer name, phone number, staff, or notes..."
            className="w-full pl-10 pr-4 py-2 bg-[#FAF8F3] border border-[#E4DFD4] rounded-xl text-xs text-[#1D1D1B] placeholder-[#8A8479] focus:outline-none focus:border-[#7E22CE]"
          />
        </div>

        <div className="flex items-center gap-2.5 w-full sm:w-auto flex-wrap">
          <select
            value={branchFilter}
            onChange={(e) => setBranchFilter(e.target.value)}
            className="px-3 py-2 bg-[#FAF8F3] border border-[#E4DFD4] rounded-xl text-xs font-bold text-[#1D1D1B] focus:outline-none cursor-pointer"
          >
            <option value="all">All Showrooms</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id.toString()}>
                {b.name}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 bg-[#FAF8F3] border border-[#E4DFD4] rounded-xl text-xs font-bold text-[#1D1D1B] focus:outline-none cursor-pointer"
          >
            <option value="all">All Status</option>
            <option value="Sold">Sold</option>
            <option value="Advance Paid">Advance Paid</option>
            <option value="Exchange">Exchange</option>
            <option value="In Hold / Follow Up">In Hold / Follow Up</option>
            <option value="Walkin">Walkin</option>
            <option value="Lost">Lost</option>
          </select>

          <select
            value={visitSourceFilter}
            onChange={(e) => setVisitSourceFilter(e.target.value)}
            className="px-3 py-2 bg-[#FAF8F3] border border-[#E4DFD4] rounded-xl text-xs font-bold text-[#7E22CE] focus:outline-none cursor-pointer"
          >
            <option value="all">All Sources</option>
            <option value="Tele Calling">Tele Calling</option>
            <option value="Social Media">Social Media</option>
            <option value="Direct Walk-in">Direct Walk-in</option>
            <option value="Outdoor Marketing">Outdoor Marketing</option>
            <option value="Reference">Reference</option>
            <option value="Existing Customer">Existing Customer</option>
          </select>

          {/* Verification / Approval Status Filter */}
          <select
            value={approvalFilter}
            onChange={(e) => setApprovalFilter(e.target.value)}
            className="px-3 py-2 bg-[#FAF8F3] border border-[#E4DFD4] rounded-xl text-xs font-bold text-[#D97706] focus:outline-none cursor-pointer"
          >
            <option value="all">All Verifications</option>
            <option value="PENDING">⏳ Pending Review</option>
            <option value="APPROVED">✓ Approved</option>
            <option value="REJECTED">✕ Rejected</option>
          </select>

          {/* Scheme Filter (3 Schemes + None) */}
          <select
            value={schemeFilter}
            onChange={(e) => setSchemeFilter(e.target.value)}
            className="px-3 py-2 bg-[#FAF8F3] border border-[#E4DFD4] rounded-xl text-xs font-bold text-[#7E22CE] focus:outline-none cursor-pointer"
          >
            <option value="all">All Schemes / Any</option>
            <option value="no_scheme">None (No Scheme)</option>
            <option value="has_scheme">✨ Any Scheme Enrolled</option>
            {SCHEMES.map((sch) => (
              <option key={sch} value={sch}>
                {sch}
              </option>
            ))}
          </select>

          {/* Date Filter Dropdown */}
          <select
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="px-3 py-2 bg-[#FAF8F3] border border-[#E4DFD4] rounded-xl text-xs font-bold text-[#1D1D1B] focus:outline-none cursor-pointer"
          >
            <option value="all">All Dates</option>
            <option value="today">Today</option>
            <option value="yesterday">Yesterday</option>
            <option value="this_week">This Week</option>
            <option value="this_month">This Month</option>
            <option value="custom">Custom Date Range</option>
          </select>

          {/* Custom Date Pickers */}
          {dateFilter === 'custom' && (
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                title="From Date"
                className="px-2.5 py-1.5 bg-[#FAF8F3] border border-[#E4DFD4] rounded-xl text-xs font-medium cursor-pointer"
              />
              <span className="text-xs text-[#8A8479] font-bold">to</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                title="To Date"
                className="px-2.5 py-1.5 bg-[#FAF8F3] border border-[#E4DFD4] rounded-xl text-xs font-medium cursor-pointer"
              />
            </div>
          )}

          {hasActiveFilters && (
            <button
              onClick={handleClearFilters}
              className="px-3 py-2 bg-[#FAF1EC] border border-[#ECCFC0] text-[#B97855] hover:bg-[#F5E2D6] rounded-xl text-xs font-bold transition-colors cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Table & Mobile Cards */}
      <div className="bg-white border border-[#E4DFD4] rounded-2xl sm:rounded-3xl p-3 sm:p-6 shadow-[0_4px_18px_rgba(40,35,25,0.045)]">
        {isLoading ? (
          <LoadingSpinner message="Loading customer walk-in records..." />
        ) : activities.length === 0 ? (
          <div className="space-y-3 text-center">
            <EmptyState
              title="No activity records found"
              description={
                branchFilter !== 'all'
                  ? `No customer logs found for ${branches.find((b) => b.id.toString() === branchFilter)?.name || 'this'} Showroom. Switch to All Branches to see all enterprise records.`
                  : 'No walk-in logs match your criteria.'
              }
            />
            {branchFilter !== 'all' && (
              <button
                type="button"
                onClick={() => {
                  setBranchFilter('all');
                  setSelectedBranchId(null);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-black text-white text-xs font-bold hover:bg-[#27272A] cursor-pointer"
              >
                <span>Show All Branches (Enterprise)</span>
              </button>
            )}
          </div>
        ) : (
          <>
          {/* Mobile Card View (< md) */}
          <div className="md:hidden space-y-3">
            {filteredActivities.map((a) => {
              const count = a.customers_count || 1;
              const customerItems = parseCustomerBreakdown(
                a.breakdown,
                count,
                a.status,
                a.customer_name,
                a.phone_number,
                a.dob,
                a.anniversary,
                a.product_value,
                a.whatsapp_number,
                a.visit_source,
                a.visit_source_note
              );
              const schemeItem = customerItems.find((ci) => ci.has_scheme || ci.scheme_name);

              return (
                <div key={a.id} className="p-3.5 rounded-2xl border border-[#E4DFD4] bg-[#FAF8F3]/60 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-extrabold text-sm text-[#1D1D1B] truncate">
                        {a.customer_name || 'Walk-in Group'}
                      </div>
                      <div className="text-[11px] text-[#5E5A52] flex items-center gap-2 flex-wrap mt-0.5">
                        <span className="font-mono">{a.activity_date}</span>
                        <span>•</span>
                        <span className="font-bold text-[#7E22CE]">{a.branch_name}</span>
                        <span>•</span>
                        <span>{a.employee_name || 'Staff'}</span>
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap shrink-0 ${
                        a.approval_status === 'APPROVED'
                          ? 'bg-[#E8F4EE] text-[#21845F] border border-[#C5E3D5]'
                          : a.approval_status === 'REJECTED'
                          ? 'bg-[#FEE2E2] text-[#DC2626] border border-[#FECACA]'
                          : 'bg-[#FEF3C7] text-[#D97706] border border-[#FDE68A]'
                      }`}
                    >
                      {a.approval_status || 'PENDING'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    {a.phone_number && (
                      <span className="font-mono text-[#5E5A52] bg-white px-2 py-0.5 rounded-md border border-[#E4DFD4]">
                        📞 {a.phone_number}
                      </span>
                    )}
                    <span className="font-bold px-2 py-0.5 rounded-md bg-white border border-[#E4DFD4] text-[#1D1D1B]">
                      {a.status || 'Walk-in'}
                    </span>
                    {a.product_value && a.product_value > 0 ? (
                      <span className="font-mono font-bold text-[#21845F] bg-[#E8F4EE] px-2 py-0.5 rounded-md">
                        ₹{a.product_value.toLocaleString('en-IN')}
                      </span>
                    ) : null}
                  </div>

                  {schemeItem?.scheme_name && (
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[11px] font-bold bg-[#FAF5FF] text-[#7E22CE] border border-[#E9D5FF]">
                        ✨ {schemeItem.scheme_name}
                      </span>
                      {schemeItem.scheme_amount && (
                        <span className="text-[11px] font-mono font-bold text-[#8A8479]">
                          ₹{Number(schemeItem.scheme_amount).toLocaleString('en-IN')}/mo
                        </span>
                      )}
                    </div>
                  )}

                  {((a as any).assigned_to_name || (a as any).assigned_to_admin) && (
                    <div className="px-2.5 py-1.5 rounded-lg bg-[#F3E8FF] text-[#7E22CE] border border-[#D8B4FE] text-[10px] font-bold">
                      Assigned to: {(a as any).assigned_to_name || 'Admin'}
                      {((a as any).assigned_by_name || (a as any).assigned_to_admin_by) && (
                        <span className="text-[#5E5A52] font-semibold">
                          {' '}• By: {(a as any).assigned_by_name || (a as any).assigned_to_admin_by}
                        </span>
                      )}
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E4DFD4]/80 flex-wrap">
                    {(a as any).can_review !== false && (a.approval_status || 'PENDING').toUpperCase() === 'PENDING' && (
                      <>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await api.post(`/api/v1/admin/customer-activities/${a.id}/review`, { action: 'APPROVE' });
                              toastSuccess('Customer log approved.');
                              window.dispatchEvent(new Event('admin-notifications-refresh'));
                              fetchActivities();
                            } catch (err: any) {
                              toastError(err?.response?.data?.detail || 'Failed to approve customer log.');
                            }
                          }}
                          className="px-3 py-1.5 rounded-xl bg-[#21845F] hover:bg-[#1A6B4C] text-white text-xs font-bold cursor-pointer"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRejectTarget(a);
                            setRejectReason('');
                          }}
                          className="px-3 py-1.5 rounded-xl bg-white border border-[#FECACA] hover:bg-[#FEE2E2] text-[#DC2626] text-xs font-bold cursor-pointer"
                        >
                          Reject
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => setViewingActivity(a)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-[#E4DFD4] text-[#7E22CE] text-xs font-bold cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>View</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table View (>= md) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-black border-b border-[#27272A] text-white uppercase font-bold text-[11px]">
                <tr className="divide-x divide-[#27272A]">
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Customer Info</th>
                  <th className="px-4 py-3">Showroom Branch</th>
                  <th className="px-4 py-3">Attending Sales Staff</th>
                  <th className="px-4 py-3">DOB & Anniversary</th>
                  <th className="px-4 py-3">Outcome Status</th>
                  <th className="px-4 py-3">Product Value (₹)</th>
                  <th className="px-4 py-3">Enrolled Scheme</th>
                  <th className="px-4 py-3">Manager Verification</th>
                  <th className="px-4 py-3">Notes & Remarks</th>
                  <th className="px-4 py-3 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D6D0C4] font-medium">
                {filteredActivities.map((a) => {
                  const count = a.customers_count || 1;
                  const customerItems = parseCustomerBreakdown(
                    a.breakdown,
                    count,
                    a.status,
                    a.customer_name,
                    a.phone_number,
                    a.dob,
                    a.anniversary,
                    a.product_value,
                    a.whatsapp_number,
                    a.visit_source,
                    a.visit_source_note
                  );

                  return (
                    <tr key={a.id} className="divide-x divide-[#E6E1D6] align-top hover:bg-[#FAF5FF] transition-colors">
                      <td className="px-4 py-3.5 text-[#8A8479] font-mono whitespace-nowrap">
                        <div className="flex items-center gap-1.5 font-bold text-[#1D1D1B]">
                          <Calendar className="w-3.5 h-3.5 text-[#8A8479]" />
                          <span>{a.activity_date}</span>
                        </div>
                      </td>

                      <td className="px-4 py-3.5 font-bold text-[#1D1D1B]">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-1.5">
                            <span>{a.customer_name || 'Walk-in Group'}</span>
                            {count > 1 && (
                              <span className="px-1.5 py-0.2 rounded-md bg-[#FAF5FF] border border-[#D8B4FE] text-[#7E22CE] text-[10px] font-bold">
                                {count} Cust
                              </span>
                            )}
                          </div>
                          {a.phone_number && (
                            <div className="font-mono text-[10px] text-[#8A8479] font-normal flex items-center gap-1 flex-wrap">
                              <Phone className="w-3 h-3 text-[#8A8479]" />
                              <span>{a.phone_number}</span>
                              {a.whatsapp_number && (
                                <span className="text-[#1E7E34] font-semibold">• WA: {a.whatsapp_number}</span>
                              )}
                            </div>
                          )}
                          {!a.phone_number && a.whatsapp_number && (
                            <div className="font-mono text-[10px] text-[#1E7E34] font-semibold">
                              WA: {a.whatsapp_number}
                            </div>
                          )}
                          {(a.visit_source || a.visit_source_note) && (
                            <div className="text-[10px] text-[#7E22CE] font-semibold">
                              Source: {a.visit_source === 'Direct Walkin' ? 'Direct Walk-in' : (a.visit_source || '—')}
                              {a.visit_source_note ? ` (${a.visit_source === 'Reference' ? 'Ref: ' : ''}${a.visit_source_note})` : ''}
                            </div>
                          )}
                          {(customerItems.some((ci) => ci.notes) || a.notes) && (
                            <div
                              className="text-[10px] text-[#5E5A52] font-normal italic max-w-[240px] truncate"
                              title={customerItems.map((ci) => ci.notes).filter(Boolean).join(' | ') || a.notes || ''}
                            >
                              Note: {customerItems.map((ci) => ci.notes).filter(Boolean).join(' | ') || a.notes}
                            </div>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3.5">
                        <span className="whitespace-nowrap inline-flex items-center shrink-0 px-2.5 py-1 rounded-full bg-[#FAF8F3] border border-[#D8B4FE] text-[#7E22CE] font-bold text-[10px]">
                          {a.branch_name}
                        </span>
                      </td>

                      <td className="px-4 py-3.5">
                        <div>
                          <span className="font-bold text-[#1D1D1B] block">
                            {a.employee_name || 'Floor Staff'}
                          </span>
                          <span className="font-mono text-[10px] text-[#8A8479]">
                            {a.employee_code || `ID #${a.employee_id}`}
                          </span>
                        </div>
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="space-y-0.5 text-[11px]">
                          {a.dob && (
                            <span className="text-[#D97706] flex items-center gap-1 font-semibold">
                              <Gift className="w-3 h-3" /> {a.dob}
                            </span>
                          )}
                          {a.anniversary && (
                            <span className="text-[#E11D48] flex items-center gap-1 font-semibold">
                              <Heart className="w-3 h-3" /> {a.anniversary}
                            </span>
                          )}
                          {!a.dob && !a.anniversary && (
                            <span className="text-[#A1A1AA]">—</span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="space-y-1">
                          <div>{getStatusBadge(a.status)}</div>
                          {customerItems.length > 1 && (
                            <div className="flex items-center gap-1 flex-wrap pt-0.5">
                              {customerItems.map((item, i) => (
                                <span
                                  key={i}
                                  className="text-[9px] font-bold px-1.5 py-0.2 rounded-sm bg-[#FAF8F3] border border-[#E4DFD4] text-[#5E5A52]"
                                  title={`${item.name || `Cust #${i + 1}`}: ${item.status}`}
                                >
                                  #{i + 1}: {item.status}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 font-mono font-bold text-[#1D1D1B]">
                        {a.product_value && a.product_value > 0 ? (
                          <span className="text-[#21845F]">
                            ₹{a.product_value.toLocaleString('en-IN')}
                          </span>
                        ) : (
                          <span className="text-[#A1A1AA] font-normal">—</span>
                        )}
                      </td>

                      {/* Enrolled Scheme (The 3 Schemes or None) */}
                      <td className="px-4 py-3.5">
                        {(() => {
                          const schemeItem = customerItems.find((ci) => ci.has_scheme || ci.scheme_name);
                          if (schemeItem && schemeItem.scheme_name) {
                            return (
                              <div className="space-y-0.5">
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#FAF5FF] text-[#7E22CE] border border-[#E9D5FF] whitespace-nowrap">
                                  ✨ {schemeItem.scheme_name}
                                </span>
                                {schemeItem.scheme_amount && (
                                  <div className="text-[10px] font-mono font-bold text-[#8A8479]">
                                    ₹{Number(schemeItem.scheme_amount).toLocaleString('en-IN')}/mo
                                  </div>
                                )}
                              </div>
                            );
                          }
                          return (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#F4F4F5] text-[#71717A] border border-[#E4E4E7]">
                              None
                            </span>
                          );
                        })()}
                      </td>

                      {/* Manager Verification (Who approved / rejected) */}
                      <td className="px-4 py-3.5">
                        {a.approval_status === 'APPROVED' ? (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#E8F4EE] text-[#21845F] border border-[#C5E3D5] whitespace-nowrap">
                              <CheckCircle2 className="w-3 h-3 text-[#21845F]" />
                              <span>Approved by {a.reviewed_by_name || 'Manager'}</span>
                            </span>
                            {a.reviewed_at && (
                              <div className="text-[9px] font-mono text-[#8A8479]">
                                {new Date(a.reviewed_at).toLocaleDateString()}
                              </div>
                            )}
                          </div>
                        ) : a.approval_status === 'REJECTED' ? (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#FEE2E2] text-[#DC2626] border border-[#FECACA] whitespace-nowrap">
                              <XCircle className="w-3 h-3 text-[#DC2626]" />
                              <span>Rejected by {a.reviewed_by_name || 'Manager'}</span>
                            </span>
                            {a.rejection_reason && (
                              <p className="text-[10px] text-[#DC2626] italic truncate max-w-[140px]" title={a.rejection_reason}>
                                {a.rejection_reason}
                              </p>
                            )}
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#FEF3C7] text-[#D97706] border border-[#FDE68A] whitespace-nowrap">
                            <Clock className="w-3 h-3 text-[#D97706]" />
                            <span>Pending Review</span>
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 text-[#5E5A52] max-w-xs space-y-1">
                        <div className="truncate" title={customerItems.map((ci) => ci.notes).filter(Boolean).join(' | ') || a.notes || ''}>
                          {customerItems.map((ci) => ci.notes).filter(Boolean).join(' | ') || a.notes || '—'}
                        </div>
                        {((a as any).supported_by_type || (a as any).supported_by_note) && (
                          <div className="text-[10px] text-[#7E22CE] font-semibold">
                            Supported: {(a as any).supported_by_type || 'Staff'} {(a as any).supported_by_note ? `— ${(a as any).supported_by_note}` : ''}
                          </div>
                        )}
                        {(a as any).referred_to_other_counter && (
                          <div className="text-[10px] text-[#21845F] font-semibold">
                            Counter Ref (+2 if Sold): {(a as any).referred_counter_note || 'Yes'}
                          </div>
                        )}
                        {((a as any).assigned_to_name || (a as any).assigned_to_admin) && (
                          <div className="px-2 py-1 rounded-lg bg-[#F3E8FF] text-[#7E22CE] border border-[#D8B4FE] text-[10px] font-bold space-y-0.5">
                            <div>Assigned to: {(a as any).assigned_to_name || 'Admin'}</div>
                            {((a as any).assigned_by_name || (a as any).assigned_to_admin_by) && (
                              <div className="text-[9.5px] font-semibold text-[#5E5A52]">
                                By: {(a as any).assigned_by_name || (a as any).assigned_to_admin_by}
                              </div>
                            )}
                            {Array.isArray((a as any).assignment_history) && (a as any).assignment_history.length > 0 && (
                              <div className="pt-0.5 border-t border-[#D8B4FE]/60 text-[9px] font-medium text-[#6B21A8]">
                                {(a as any).assignment_history.map((h: any, idx: number) => (
                                  <div key={idx}>{idx + 1}. {h.from} → {h.to}</div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {(a as any).can_review !== false && (a.approval_status || 'PENDING').toUpperCase() === 'PENDING' && (
                            <>
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await api.post(`/api/v1/admin/customer-activities/${a.id}/review`, { action: 'APPROVE' });
                                    toastSuccess('Customer log approved.');
                                    window.dispatchEvent(new Event('admin-notifications-refresh'));
                                    fetchActivities();
                                  } catch (err: any) {
                                    toastError(err?.response?.data?.detail || 'Failed to approve customer log.');
                                  }
                                }}
                                className="px-2.5 py-1 rounded-lg bg-[#21845F] hover:bg-[#1A6B4C] text-white text-[10px] font-bold cursor-pointer"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRejectTarget(a);
                                  setRejectReason('');
                                }}
                                className="px-2.5 py-1 rounded-lg bg-white border border-[#FECACA] hover:bg-[#FEE2E2] text-[#DC2626] text-[10px] font-bold cursor-pointer"
                              >
                                Reject
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => setViewingActivity(a)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#FAF8F3] hover:bg-[#F3E8FF] border border-[#E4DFD4] hover:border-[#D8B4FE] text-[#7E22CE] text-[11px] font-bold cursor-pointer transition-colors"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View</span>
                          </button>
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

      <CustomerActivityViewModal
        isOpen={!!viewingActivity}
        onClose={() => setViewingActivity(null)}
        activity={viewingActivity}
      />

      {rejectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-red-100 text-red-600 flex items-center justify-center">
                <XCircle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-[#1D1D1B]">Reject Customer Log</h3>
                <p className="text-xs text-[#6B6559]">
                  {rejectTarget.customer_name || 'Customer'} ({rejectTarget.employee_name || 'Staff'})
                </p>
              </div>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  setIsRejecting(true);
                  await api.post(`/api/v1/admin/customer-activities/${rejectTarget.id}/review`, {
                    action: 'REJECT',
                    rejection_reason: rejectReason.trim() || 'Declined by Admin',
                  });
                  toastSuccess('Customer log rejected.');
                  window.dispatchEvent(new Event('admin-notifications-refresh'));
                  setRejectTarget(null);
                  setRejectReason('');
                  fetchActivities();
                } catch (err: any) {
                  toastError(err?.response?.data?.detail || 'Failed to reject customer log.');
                } finally {
                  setIsRejecting(false);
                }
              }}
              className="space-y-4"
            >
              <textarea
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Reason for rejecting this customer log..."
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
                  disabled={isRejecting}
                  className="px-4 py-2 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-bold cursor-pointer"
                >
                  {isRejecting ? 'Rejecting...' : 'Confirm Reject'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
};
