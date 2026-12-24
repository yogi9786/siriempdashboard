import React, { useEffect, useState } from 'react';
import {
  UserCheck,
  Search,
  Plus,
  Download,
  Calendar,
  Phone,
  User,
  Heart,
  Gift,
  IndianRupee,
  CheckCircle2,
  Clock,
  XCircle,
  Edit2,
  Trash2,
  ArrowUpDown,
  Filter,
  Sparkles,
  Users,
  RotateCcw,
  Building2,
  FileText,
  Award,
  Star,
  MessageSquareHeart,
  MessageSquare,
  Send,
  Eye,
} from 'lucide-react';
import { CustomerActivity, Employee, WhatsAppCustomerRecipient } from '../../../types';
import { Button } from '../../../components/shared/ui/Button';
import { LoadingSpinner } from '../../../components/shared/ui/LoadingSpinner';
import { EmptyState } from '../../../components/shared/ui/EmptyState';
import { ConfirmDialog } from '../../../components/shared/ui/ConfirmDialog';
import { CustomerActivityModal } from '../../../components/shared/customers/CustomerActivityModal';
import { CustomerActivityViewModal } from '../../../components/shared/customers/CustomerActivityViewModal';
import { SendWhatsAppModal } from '../../../components/shared/whatsapp/SendWhatsAppModal';
import { useToast } from '../../../context/ToastContext';
import { useAuth } from '../../../context/AuthContext';
import {
  parseCustomerBreakdown,
  exportCustomerActivitiesToCSV,
} from '../../../utils/customerUtils';
import { ActivityNotesDisplay } from '../../../components/shared/customers/ActivityNotesDisplay';
import api from '../../../api/client';

export const CustomerActivityPage: React.FC = () => {
  const { selectedBranch } = useAuth();
  const { success, error: toastError } = useToast();

  const [activities, setActivities] = useState<CustomerActivity[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Filters
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [selectedEmpFilter, setSelectedEmpFilter] = useState<string>('all');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<string>('all');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');

  // Modals
  const [showAddModal, setShowAddModal] = useState<boolean>(false);
  const [editingActivity, setEditingActivity] = useState<CustomerActivity | null>(null);
  const [viewingActivity, setViewingActivity] = useState<CustomerActivity | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CustomerActivity | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);

  // WhatsApp Campaign & Customer Bulk Selection
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [isWhatsAppModalOpen, setIsWhatsAppModalOpen] = useState<boolean>(false);
  const [whatsAppRecipients, setWhatsAppRecipients] = useState<WhatsAppCustomerRecipient[]>([]);


  const fetchData = async () => {
    try {
      setIsLoading(true);
      const params: Record<string, any> = {};
      if (dateFilter && dateFilter !== 'all' && dateFilter !== 'custom') {
        params.date_filter = dateFilter;
      }
      if (fromDate) params.from_date = fromDate;
      if (toDate) params.to_date = toDate;

      const [actRes, empRes] = await Promise.all([
        api.get<CustomerActivity[]>('/api/v1/customers', { params }),
        api.get<Employee[]>('/api/v1/employees'),
      ]);
      setActivities(actRes.data);
      setEmployees(empRes.data);
    } catch (err) {
      console.error('Failed to load customer activities:', err);
      toastError('Failed to fetch customer activities.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [dateFilter, fromDate, toDate]);

  const handleClearFilters = () => {
    setSearchTerm('');
    setSelectedEmpFilter('all');
    setSelectedStatusFilter('all');
    setDateFilter('all');
    setFromDate('');
    setToDate('');
  };

  const hasActiveFilters =
    searchTerm.trim() !== '' ||
    selectedEmpFilter !== 'all' ||
    selectedStatusFilter !== 'all' ||
    dateFilter !== 'all' ||
    fromDate !== '' ||
    toDate !== '';

  // Filtered Activities
  const filteredActivities = activities.filter((act) => {
    // 1. Employee filter
    if (selectedEmpFilter !== 'all' && act.employee_id.toString() !== selectedEmpFilter) {
      return false;
    }

    // 2. Status filter (Sold, Interested, Lost, all) across all employees
    if (selectedStatusFilter !== 'all') {
      const breakdownItems = parseCustomerBreakdown(
        act.breakdown,
        act.customers_count || 1,
        act.status,
        act.customer_name,
        act.phone_number
      );
      const target = selectedStatusFilter.toLowerCase();
      const checkStatus = (st: string) => {
        const s = (st || '').toLowerCase();
        if (target === 'sold') return s.includes('sold') || s.includes('closed');
        if (target === 'exchange') return s.includes('exchange');
        if (target === 'in hold' || target === 'hold' || target.includes('hold')) return s.includes('hold') || s.includes('follow');
        if (target === 'interested') return s.includes('interested');
        if (target === 'lost') return s.includes('lost');
        return s === target;
      };
      const matchesStatus = checkStatus(act.status) || breakdownItems.some((b) => checkStatus(b.status));
      if (!matchesStatus) return false;
    }

    // 3. Date filter
    if (dateFilter !== 'all') {
      const today = new Date();
      const todayStr = today.toISOString().split('T')[0];
      const yest = new Date(today);
      yest.setDate(yest.getDate() - 1);
      const yestStr = yest.toISOString().split('T')[0];

      if (dateFilter === 'today' && act.activity_date !== todayStr) {
        return false;
      }
      if (dateFilter === 'yesterday' && act.activity_date !== yestStr) {
        return false;
      }
      if (dateFilter === 'this_week') {
        const d = new Date(act.activity_date);
        const diffDays = Math.floor((today.getTime() - d.getTime()) / (1000 * 3600 * 24));
        if (diffDays > 7 || diffDays < 0) return false;
      }
      if (dateFilter === 'this_month') {
        const d = new Date(act.activity_date);
        if (d.getMonth() !== today.getMonth() || d.getFullYear() !== today.getFullYear()) {
          return false;
        }
      }
      if (dateFilter === 'custom') {
        if (fromDate && act.activity_date < fromDate) return false;
        if (toDate && act.activity_date > toDate) return false;
      }
    }

    // 4. Search term
    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase();
      const nameMatch = (act.customer_name || '').toLowerCase().includes(term);
      const phoneMatch = (act.phone_number || '').includes(term);
      const waMatch = (act.whatsapp_number || '').includes(term);
      const sourceMatch = (act.visit_source || '').toLowerCase().includes(term);
      const sourceNoteMatch = (act.visit_source_note || '').toLowerCase().includes(term);
      const empMatch = (act.employee_name || '').toLowerCase().includes(term);
      const empCodeMatch = (act.employee_code || '').toLowerCase().includes(term);
      const notesMatch = (act.notes || '').toLowerCase().includes(term);
      const breakdownMatch = (act.breakdown || '').toLowerCase().includes(term);
      if (
        !nameMatch &&
        !phoneMatch &&
        !waMatch &&
        !sourceMatch &&
        !sourceNoteMatch &&
        !empMatch &&
        !empCodeMatch &&
        !notesMatch &&
        !breakdownMatch
      ) {
        return false;
      }
    }

    return true;
  });

  // KPI Calculations
  const totalFootfall = activities.reduce((sum, a) => sum + (a.customers_count || 0), 0);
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

  // Customer Selection & WhatsApp Campaign Helpers
  const hasDigitsPhone = (p?: string | null) => (p || '').replace(/\D/g, '').length >= 10;

  const extractRecipientsForActivity = (act: CustomerActivity) => {
    const items = parseCustomerBreakdown(
      act.breakdown,
      act.customers_count || 1,
      act.status,
      act.customer_name,
      act.phone_number,
      act.dob,
      act.anniversary,
      act.product_value,
      act.whatsapp_number,
      act.visit_source,
      act.visit_source_note
    );
    const list: { name: string; phone: string }[] = [];
    for (const item of items) {
      const num = (item.whatsapp_number || item.phone || '').trim();
      if (hasDigitsPhone(num)) {
        list.push({
          name: item.name || act.customer_name || 'Customer',
          phone: num,
        });
      }
    }
    if (list.length === 0) {
      const topNum = (act.whatsapp_number || act.phone_number || '').trim();
      if (hasDigitsPhone(topNum)) {
        list.push({
          name: act.customer_name || 'Customer',
          phone: topNum,
        });
      }
    }
    return list;
  };

  const hasValidActivityPhone = (act: CustomerActivity) => extractRecipientsForActivity(act).length > 0;

  const eligibleActivities = filteredActivities.filter(hasValidActivityPhone);
  const isAllSelected =
    eligibleActivities.length > 0 &&
    eligibleActivities.every((a) => selectedIds.has(a.id));
  const isSomeSelected =
    eligibleActivities.some((a) => selectedIds.has(a.id)) && !isAllSelected;

  const handleToggleSelectAll = () => {
    if (isAllSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(eligibleActivities.map((a) => a.id)));
    }
  };

  const handleToggleSelectOne = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleOpenBulkWhatsApp = () => {
    const seen = new Set<string>();
    const selectedCustomers: { name: string; phone: string }[] = [];
    for (const act of activities) {
      if (!selectedIds.has(act.id)) continue;
      for (const rec of extractRecipientsForActivity(act)) {
        const key = rec.phone.replace(/\D/g, '').slice(-10);
        if (seen.has(key)) continue;
        seen.add(key);
        selectedCustomers.push(rec);
      }
    }
    if (selectedCustomers.length === 0) {
      toastError('Please select at least one customer with a valid 10-digit phone number.');
      return;
    }
    setWhatsAppRecipients(selectedCustomers);
    setIsWhatsAppModalOpen(true);
  };

  const handleOpenSingleWhatsApp = (act: CustomerActivity) => {
    const waNum = (act.whatsapp_number || act.phone_number || '').trim();
    if (!waNum || waNum.length < 10) {
      toastError(`Customer ${act.customer_name || 'Walk-in'} does not have a valid 10-digit WhatsApp/phone number.`);
      return;
    }
    setWhatsAppRecipients([
      {
        name: act.customer_name || 'Customer',
        phone: waNum,
      },
    ]);
    setIsWhatsAppModalOpen(true);
  };

  // Handle Delete
  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      setIsDeleting(true);
      await api.delete(`/api/v1/customers/${deleteTarget.id}`);
      success('Customer activity record deleted.');
      setDeleteTarget(null);
      fetchData();
    } catch (err: any) {
      toastError(err.response?.data?.detail || 'Failed to delete activity.');
    } finally {
      setIsDeleting(false);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'Sold':
        return (
          <span style={{ whiteSpace: 'nowrap' }} className="whitespace-nowrap inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#E8F4EE] text-[#21845F] border border-[#C5E3D5] shrink-0 select-none">
            <CheckCircle2 className="w-3 h-3 text-[#21845F]" />
            <span>Sold</span>
          </span>
        );
      case 'Advance Paid':
        return (
          <span style={{ whiteSpace: 'nowrap' }} className="whitespace-nowrap inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#FEF3C7] text-[#B45309] border border-[#FDE68A] shrink-0 select-none">
            <Clock className="w-3 h-3 text-[#B45309]" />
            <span>Advance Paid</span>
          </span>
        );
      case 'Exchange':
        return (
          <span style={{ whiteSpace: 'nowrap' }} className="whitespace-nowrap inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A] shrink-0 select-none">
            <ArrowUpDown className="w-3 h-3 text-[#92400E]" />
            <span>Exchange</span>
          </span>
        );
      case 'In Hold / Follow Up':
      case 'In Hold':
      case 'Follow Up':
        return (
          <span style={{ whiteSpace: 'nowrap' }} className="whitespace-nowrap inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#FAF1EC] text-[#B97855] border border-[#ECCFC0] shrink-0 select-none">
            <Clock className="w-3 h-3 text-[#B97855]" />
            <span>In Hold / Follow Up</span>
          </span>
        );
      case 'Lost':
        return (
          <span style={{ whiteSpace: 'nowrap' }} className="whitespace-nowrap inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#FEE2E2] text-[#DC2626] border border-[#FECACA] shrink-0 select-none">
            <XCircle className="w-3 h-3 text-[#DC2626]" />
            <span>Lost</span>
          </span>
        );
      case 'Window Shopping':
      case 'Walkin':
      default:
        return (
          <span style={{ whiteSpace: 'nowrap' }} className="whitespace-nowrap inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#FAF8F3] text-[#8A8479] border border-[#E4DFD4] shrink-0 select-none">
            <Users className="w-3 h-3 text-[#8A8479]" />
            <span>Window Shopping</span>
          </span>
        );
    }
  };

  return (
    <div className="space-y-6 pb-16">
      {/* 1. Hero Banner Matching EmployeeListPage Style */}
      <div className="relative bg-linear-to-br from-[#FAF8F3] via-white to-[#F0F4F8] border border-[#C5D5E6] rounded-3xl p-6 sm:p-8 shadow-sm text-[#1D1D1B] overflow-hidden">
        {/* Subtle Ambient Blue Shimmer */}
        <div className="absolute top-0 left-0 right-0 h-0.5 bg-linear-to-r from-transparent via-[#536B8A] to-transparent opacity-60 animate-pulse" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2.5">
            {/* Showroom Badge */}
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-white backdrop-blur-xs text-[#536B8A] border border-[#C5D5E6] flex items-center gap-2 shadow-2xs">
                <span className="w-2 h-2 rounded-full bg-[#536B8A] animate-pulse" />
                <span>{selectedBranch?.name || 'Showroom'} Footfall</span>
              </span>

              <span className="text-xs font-bold px-3 py-1 rounded-full bg-[#EDF2F7] text-[#536B8A] border border-[#C5D5E6] shadow-2xs">
                {activities.length} Activity Logs ({totalFootfall} Customers)
              </span>
            </div>

            {/* Title & Subtitle */}
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-[#1D1D1B] tracking-tight flex items-center gap-2.5">
                <UserCheck className="w-6 h-6 text-[#536B8A]" />
                <span>Customers Directory & Activity</span>
              </h1>
              <p className="text-xs sm:text-sm text-[#536B8A] font-medium mt-1 max-w-2xl">
                Log showroom customer walk-ins, sales closures, contacts, birthdays, anniversaries, and export records for <span className="font-bold text-[#1D1D1B] underline decoration-[#536B8A]/40 underline-offset-2">{selectedBranch?.name || 'Showroom'}</span>
              </p>
            </div>
          </div>

          {/* Quick Actions Header Buttons */}
          <div className="flex items-center gap-2.5 w-full md:w-auto shrink-0">
            {/* + Log Customer Activity */}
            <button
              onClick={() => {
                setEditingActivity(null);
                setShowAddModal(true);
              }}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#536B8A] hover:bg-[#40546D] text-white text-xs font-bold shadow-sm transition-all cursor-pointer hover:scale-[1.02]"
            >
              <Plus className="w-4 h-4 text-white shrink-0" />
              <span className="truncate">+ Log Customer Activity</span>
            </button>
          </div>
        </div>
      </div>

      {/* 2. Metric KPI Cards (Cohesive Slate Sapphire & Gold Layout) */}
      <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        {/* Total Footfall */}
        <div className="bg-white border border-[#C5D5E6] hover:border-[#536B8A] rounded-2xl p-4 sm:p-5 shadow-[0_4px_18px_rgba(40,35,25,0.045)] flex items-center justify-between transition-colors min-w-0">
          <div className="min-w-0 flex-1">
            <span className="text-[10px] sm:text-[11px] font-bold text-[#536B8A] uppercase tracking-wider block mb-1 truncate">
              Total Footfall
            </span>
            <div className="text-xl sm:text-2xl font-bold text-[#1D1D1B] truncate">{totalFootfall}</div>
            <span className="text-[10px] text-[#536B8A] font-medium block truncate">Attended Visitors</span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#EDF2F7] border border-[#C5D5E6] text-[#536B8A] flex items-center justify-center font-bold shrink-0">
            <Users className="w-4 h-4" />
          </div>
        </div>

        {/* Sold / Closed (Green Accent) */}
        <div className="bg-white border border-[#E4DFD4] hover:border-[#C5E3D5] rounded-2xl p-4 sm:p-5 shadow-[0_4px_18px_rgba(40,35,25,0.045)] flex items-center justify-between transition-colors min-w-0">
          <div className="min-w-0 flex-1">
            <span className="text-[10px] sm:text-[11px] font-bold text-[#21845F] uppercase tracking-wider block mb-1 truncate">
              Sold / Closed
            </span>
            <div className="text-xl sm:text-2xl font-bold text-[#21845F] truncate">{totalSold}</div>
            <span className="text-[10px] text-[#21845F] font-semibold flex items-center gap-1 truncate">
              <span className="w-1.5 h-1.5 rounded-full bg-[#21845F] shrink-0" />
              <span>{totalFootfall > 0 ? Math.round((totalSold / totalFootfall) * 100) : 0}% Conversion</span>
            </span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#E8F4EE] border border-[#C5E3D5] text-[#21845F] flex items-center justify-center font-bold shrink-0">
            <CheckCircle2 className="w-4 h-4" />
          </div>
        </div>

        {/* Exchange (Slate Sapphire) */}
        <div className="bg-white border border-[#E4DFD4] hover:border-[#C5D5E6] rounded-2xl p-4 sm:p-5 shadow-[0_4px_18px_rgba(40,35,25,0.045)] flex items-center justify-between transition-colors min-w-0">
          <div className="min-w-0 flex-1">
            <span className="text-[10px] sm:text-[11px] font-bold text-[#536B8A] uppercase tracking-wider block mb-1 truncate">
              Exchange
            </span>
            <div className="text-xl sm:text-2xl font-bold text-[#536B8A] truncate">{totalExchange}</div>
            <span className="text-[10px] text-[#536B8A] font-semibold block truncate">Exchanged Pieces</span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#EDF2F7] border border-[#C5D5E6] text-[#536B8A] flex items-center justify-center font-bold shrink-0">
            <ArrowUpDown className="w-4 h-4 text-[#536B8A]" />
          </div>
        </div>

        {/* In Hold / Follow Up */}
        <div className="bg-white border border-[#E4DFD4] hover:border-[#ECCFC0] rounded-2xl p-4 sm:p-5 shadow-[0_4px_18px_rgba(40,35,25,0.045)] flex items-center justify-between transition-colors min-w-0">
          <div className="min-w-0 flex-1">
            <span className="text-[10px] sm:text-[11px] font-bold text-[#B97855] uppercase tracking-wider block mb-1 truncate">
              In Hold / Follow Up
            </span>
            <div className="text-xl sm:text-2xl font-bold text-[#B97855] truncate">{totalInHold}</div>
            <span className="text-[10px] text-[#B97855] font-semibold block truncate">Active Leads</span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#FAF1EC] border border-[#ECCFC0] text-[#B97855] flex items-center justify-center font-bold shrink-0">
            <Clock className="w-4 h-4 text-[#B97855]" />
          </div>
        </div>

        {/* Deals Value (₹) */}
        <div className="bg-white border border-[#E4DFD4] hover:border-[#C5D5E6] rounded-2xl p-4 sm:p-5 shadow-[0_4px_18px_rgba(40,35,25,0.045)] flex items-center justify-between col-span-2 sm:col-span-2 lg:col-span-1 transition-colors min-w-0">
          <div className="min-w-0 flex-1">
            <span className="text-[10px] sm:text-[11px] font-bold text-[#8A8479] uppercase tracking-wider block mb-1 truncate">
              Deals Value
            </span>
            <div className="text-xl sm:text-2xl font-bold text-[#1D1D1B] font-mono truncate">
              ₹{totalProductValue.toLocaleString('en-IN')}
            </div>
            <span className="text-[10px] text-[#8A8479] font-medium block truncate">Closed Purchases</span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#FAF8F3] border border-[#E4DFD4] text-[#8A8479] flex items-center justify-center font-bold shrink-0">
            <IndianRupee className="w-4 h-4 text-[#536B8A]" />
          </div>
        </div>
      </div>

      {/* Status Filter Pills (Requirement 6: Lost, Interested, Sold across all employees) */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 bg-[#FAF8F5] border border-[#E6E1D6] p-3 sm:p-3.5 rounded-2xl shadow-2xs">
        <div className="flex flex-wrap items-center gap-2 p-0.5">
          <span className="font-bold text-[#6B6559] mr-1 uppercase tracking-wider text-[10px] shrink-0">Filter Status:</span>
          {[
            { id: 'all', label: 'All Customers', count: activities.length, color: 'text-[#1D1D1B] bg-white border-[#CBD5E1]' },
            { id: 'Sold', label: 'Sold', count: totalSold, color: 'text-[#166534] bg-[#F0FDF4] border-[#BBF7D0]' },
            { id: 'Exchange', label: 'Exchange', count: totalExchange, color: 'text-[#1E40AF] bg-[#EFF6FF] border-[#BFDBFE]' },
            { id: 'In Hold', label: 'In Hold', count: totalInHold, color: 'text-[#B45309] bg-[#FFFBEB] border-[#FDE68A]' },
            { id: 'Interested', label: 'Interested', count: activities.filter(a => (a.status || '').toLowerCase().includes('interested')).length, color: 'text-[#92400E] bg-[#FEF3C7] border-[#FDE68A]' },
            { id: 'Lost', label: 'Lost', count: activities.filter(a => (a.status || '').toLowerCase().includes('lost')).length, color: 'text-[#991B1B] bg-[#FEF2F2] border-[#FECACA]' },
          ].map((pill) => {
            const isSelected = selectedStatusFilter.toLowerCase() === pill.id.toLowerCase();
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => setSelectedStatusFilter(pill.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border transition-all cursor-pointer flex items-center gap-1.5 shrink-0 whitespace-nowrap ${
                  isSelected
                    ? 'ring-2 ring-[#7E22CE] ring-offset-1 shadow-xs ' + pill.color
                    : 'bg-white text-[#6B6559] border-[#E6E1D6] hover:bg-[#FAF8F5]'
                }`}
              >
                <span>{pill.label}</span>
                <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-black/5 font-mono">
                  {pill.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* WhatsApp Selection & Send Action Controls */}
        <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
          <button
            type="button"
            onClick={handleToggleSelectAll}
            className="flex-1 sm:flex-initial justify-center px-3 py-2 sm:py-1.5 rounded-xl text-xs font-bold border border-[#C5D5E6] bg-white text-[#536B8A] hover:bg-[#EDF2F7] transition-all cursor-pointer flex items-center gap-1.5 shadow-2xs"
            title={isAllSelected ? 'Deselect all' : 'Select all eligible customers with phone numbers'}
          >
            <input
              type="checkbox"
              checked={isAllSelected}
              ref={(el) => {
                if (el) el.indeterminate = isSomeSelected;
              }}
              onChange={() => {}}
              className="w-3.5 h-3.5 rounded text-[#16A34A] focus:ring-[#16A34A] cursor-pointer shrink-0"
            />
            <span className="truncate">{isAllSelected ? 'Deselect All' : `Select All (${eligibleActivities.length})`}</span>
          </button>

          <button
            type="button"
            onClick={handleOpenBulkWhatsApp}
            disabled={selectedIds.size === 0}
            className={`flex-1 sm:flex-initial justify-center px-3.5 py-2 sm:py-1.5 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition-all cursor-pointer shadow-xs ${
              selectedIds.size > 0
                ? 'bg-linear-to-r from-[#16A34A] to-[#15803D] text-white hover:from-[#15803D] hover:to-[#166534] shadow-[#16A34A]/25'
                : 'bg-[#E5E7EB] text-[#9CA3AF] cursor-not-allowed opacity-70'
            }`}
          >
            <Send className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Send WhatsApp {selectedIds.size > 0 ? `(${selectedIds.size})` : ''}</span>
          </button>
        </div>
      </div>

      {/* 2b. Floating Selection Banner when items are selected */}
      {selectedIds.size > 0 && (
        <div className="bg-linear-to-r from-[#18181B] via-[#222226] to-[#27272A] border border-[#3F3F46] rounded-2xl p-4 shadow-lg flex flex-col sm:flex-row items-center justify-between gap-3 text-white animate-in fade-in slide-in-from-top-2">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#16A34A]/20 border border-[#16A34A]/40 text-[#4ADE80] flex items-center justify-center shrink-0">
              <MessageSquare className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-extrabold text-white flex items-center gap-2">
                <span>{selectedIds.size} Customer{selectedIds.size > 1 ? 's' : ''} Selected</span>
                <span className="px-2 py-0.5 rounded-full bg-[#16A34A] text-white text-[10px] font-bold uppercase tracking-wider">
                  Bulk Outreach Ready
                </span>
              </div>
              <p className="text-[11px] text-[#A1A1AA]">
                Dispatch promotional offers, exchange invites, or follow-ups to selected customers
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold text-[#D4D4D8] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              Clear Selection
            </button>

            <button
              type="button"
              onClick={handleOpenBulkWhatsApp}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-extrabold text-white bg-linear-to-r from-[#16A34A] to-[#15803D] hover:from-[#15803D] hover:to-[#166534] shadow-md shadow-[#16A34A]/30 transition-all cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send WhatsApp ({selectedIds.size})</span>
            </button>
          </div>
        </div>
      )}

      {/* 3. Toolbar: Search & Filters (Responsive Layout) */}
      <div className="bg-white border border-[#E4DFD4] rounded-2xl p-3.5 sm:p-4 shadow-[0_4px_18px_rgba(40,35,25,0.045)] flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
        {/* Search */}
        <div className="w-full lg:w-72 xl:w-80 relative flex items-center shrink-0">
          <Search className="absolute left-3.5 w-4 h-4 text-[#536B8A]" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by customer name, phone, staff, notes..."
            className="w-full pl-9 pr-3.5 py-2.5 input-luxury-beige rounded-xl text-xs transition-all font-medium"
          />
        </div>

        {/* Filters Grid */}
        <div className="w-full lg:w-auto flex-1 grid grid-cols-1 sm:grid-cols-3 lg:flex items-center gap-2 lg:justify-end">
          {/* Staff Member Filter */}
          <select
            value={selectedEmpFilter}
            onChange={(e) => setSelectedEmpFilter(e.target.value)}
            className="w-full lg:w-auto select-luxury-slate rounded-xl px-3 py-2.5 text-xs font-semibold cursor-pointer"
          >
            <option value="all">All Staff Members</option>
            {employees.map((emp) => (
              <option key={emp.id} value={emp.id.toString()}>
                {emp.full_name} ({emp.employee_code})
              </option>
            ))}
          </select>

          {/* Outcome Filter */}
          <select
            value={selectedStatusFilter}
            onChange={(e) => setSelectedStatusFilter(e.target.value)}
            className="w-full lg:w-auto select-luxury-slate rounded-xl px-3 py-2.5 text-xs font-semibold cursor-pointer"
          >
            <option value="all">All Outcomes</option>
            <option value="Sold">Sold</option>
            <option value="Advance Paid">Advance Paid</option>
            <option value="Exchange">Exchange (Gold / Diamond / Silver)</option>
            <option value="In Hold / Follow Up">In Hold / Follow Up</option>
            <option value="Interested">Interested</option>
            <option value="Lost">Lost</option>
            <option value="Walkin">Walkin (General)</option>
          </select>

          {/* Date Range Filter */}
          <select
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="w-full lg:w-auto select-luxury-slate rounded-xl px-3 py-2.5 text-xs font-semibold cursor-pointer"
          >
            <option value="all">All Dates</option>
            <option value="today">Today</option>
            <option value="yesterday">Yesterday</option>
            <option value="this_week">This Week</option>
            <option value="this_month">This Month</option>
            <option value="custom">Custom Date Range</option>
          </select>

          {/* Custom Date Inputs when Custom is selected */}
          {dateFilter === 'custom' && (
            <div className="flex items-center gap-1.5 w-full sm:w-auto">
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                title="From Date"
                className="w-full sm:w-auto px-2.5 py-2 input-luxury-beige rounded-xl text-xs font-medium cursor-pointer"
              />
              <span className="text-xs text-[#8A8479] font-bold">to</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                title="To Date"
                className="w-full sm:w-auto px-2.5 py-2 input-luxury-beige rounded-xl text-xs font-medium cursor-pointer"
              />
            </div>
          )}

          {/* Quick Refresh / Fetch Data Button */}
          <button
            onClick={fetchData}
            title="Fetch and refresh latest customer activity logs"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-semibold text-[#536B8A] bg-[#EDF2F7] border border-[#C5D5E6] hover:bg-[#E2E8F0] transition-colors cursor-pointer shrink-0"
          >
            <RotateCcw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Fetch / Refresh</span>
          </button>

          {hasActiveFilters && (
            <button
              onClick={handleClearFilters}
              title="Clear active filters"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-semibold text-[#B97855] bg-[#FAF1EC] border border-[#ECCFC0] hover:bg-[#F5E2D6] transition-colors cursor-pointer shrink-0"
            >
              <XCircle className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          )}
        </div>
      </div>

      {/* 4. Customer Directory Records Table & Mobile Cards */}
      {isLoading ? (
        <div className="py-20 flex justify-center bg-white border border-[#E4DFD4] rounded-3xl shadow-2xs">
          <LoadingSpinner message="Loading showroom customer records..." />
        </div>
      ) : filteredActivities.length === 0 ? (
        <EmptyState
          title="No customer activity records found"
          description="Log showroom customer interactions, closed deals, or adjust your filters."
          icon={UserCheck}
          actionText="+ Log Customer Activity"
          onAction={() => {
            setEditingActivity(null);
            setShowAddModal(true);
          }}
          actionIcon={<Plus className="w-4 h-4" />}
        />
      ) : (
        <div className="bg-white border border-[#E4DFD4] rounded-3xl overflow-hidden shadow-[0_4px_18px_rgba(40,35,25,0.045)]">
          {/* Mobile Card View (< md) */}
          <div className="md:hidden p-3 space-y-3 bg-[#FAF8F3]">
            {filteredActivities.map((act, idx) => {
              const customerItems = parseCustomerBreakdown(
                act.breakdown,
                act.customers_count || 1,
                act.status,
                act.customer_name,
                act.phone_number,
                act.dob,
                act.anniversary,
                act.product_value,
                act.whatsapp_number,
                act.visit_source,
                act.visit_source_note
              );

              return (
                <div
                  key={act.id}
                  className={`p-3.5 space-y-3 rounded-2xl border shadow-xs transition-colors ${
                    selectedIds.has(act.id)
                      ? 'bg-[#F0FDF4]/80 border-[#86EFAC] ring-1 ring-[#16A34A]/20'
                      : 'bg-white border-[#DDD6C8]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#EDE9E0]">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-md bg-[#F4F1EA] text-[#5E5A52] border border-[#E4DFD4]">
                      Customer #{idx + 1} • {act.activity_date}
                    </span>
                    <span className="text-[10px] font-semibold text-[#536B8A] truncate max-w-[140px]">
                      {act.employee_name || 'Staff'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(act.id)}
                        onChange={() => handleToggleSelectOne(act.id)}
                        disabled={!hasValidActivityPhone(act)}
                        title={
                          hasValidActivityPhone(act)
                            ? `Select ${act.customer_name || 'Customer'}`
                            : 'No valid phone number for WhatsApp'
                        }
                        className="mt-1 w-4 h-4 rounded text-[#16A34A] border-[#C5D5E6] focus:ring-[#16A34A] cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm text-[#1D1D1B] truncate">
                            {act.customer_name || 'Walk-in Customer'}
                          </span>
                          {(act.customers_count || 1) > 1 && (
                            <span className="px-2 py-0.5 rounded-full bg-[#EDF2F7] border border-[#C5D5E6] text-[#536B8A] text-[10px] font-bold shrink-0">
                              {act.customers_count} Customers
                            </span>
                          )}
                        </div>
                        {act.phone_number ? (
                          <div className="text-xs text-[#536B8A] font-mono flex items-center gap-2 mt-0.5 flex-wrap">
                            <a href={`tel:${act.phone_number}`} className="flex items-center gap-1 hover:underline">
                              <Phone className="w-3.5 h-3.5" />
                              <span>{act.phone_number}</span>
                            </a>
                            {act.whatsapp_number && (
                              <span className="text-[11px] text-[#1E7E34] font-semibold">• WA: {act.whatsapp_number}</span>
                            )}
                          </div>
                        ) : act.whatsapp_number ? (
                          <p className="text-xs text-[#1E7E34] font-mono mt-0.5">WA: {act.whatsapp_number}</p>
                        ) : (
                          <p className="text-[11px] text-[#8A8479] mt-0.5">No phone provided</p>
                        )}
                        {act.visit_source && (
                          <p className="text-[11px] text-[#7E22CE] font-semibold mt-0.5">
                            Source: {act.visit_source === 'Direct Walkin' ? 'Direct Walk-in' : act.visit_source}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0 ml-auto">
                      <button
                        onClick={() => setViewingActivity(act)}
                        className="p-1.5 rounded-lg text-[#5E5A52] hover:text-[#1D1D1B] hover:bg-[#FAF8F3] transition-colors cursor-pointer border border-[#E4DFD4]"
                        title="View Customer Details"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      {String(act.status || '').toLowerCase() === 'advance paid' && (
                        <button
                          onClick={async () => {
                            try {
                              await api.post(`/api/v1/customers/${act.id}/mark-sold`, {});
                              success('Customer moved to Sold and WhatsApp updated.');
                              fetchData();
                            } catch (err: any) {
                              toastError(err?.response?.data?.detail || 'Failed to mark as Sold.');
                            }
                          }}
                          className="px-2 py-1 rounded-lg bg-[#E8F4EE] border border-[#86EFAC] text-[#15803D] text-[10px] font-bold hover:bg-[#DCFCE7] cursor-pointer"
                          title="Move Advance Paid to Sold"
                        >
                          Mark Sold
                        </button>
                      )}
                      {getStatusBadge(act.status)}
                      {act.approval_status === 'PENDING' && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-[#FEF3C7] text-[#D97706] border border-[#FDE68A]">
                          <Clock className="w-2 h-2 text-[#D97706]" />
                          <span>Pending</span>
                        </span>
                      )}
                      <button
                        onClick={() => handleOpenSingleWhatsApp(act)}
                        disabled={!(act.whatsapp_number && act.whatsapp_number.trim().length >= 10) && !(act.phone_number && act.phone_number.trim().length >= 10)}
                        className="p-1.5 rounded-lg text-[#16A34A] hover:text-[#15803D] hover:bg-[#DCFCE7] transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                        title="Send WhatsApp Message"
                      >
                        <Send className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={async () => {
                          try {
                            await api.post(`/api/v1/customers/${act.id}/assign-admin`);
                            success('Customer log assigned to Admin.');
                            fetchData();
                          } catch {
                            toastError('Failed to assign to Admin.');
                          }
                        }}
                        disabled={Boolean((act as any).assigned_to_admin)}
                        className="px-2 py-1 rounded-lg bg-[#FAF5FF] border border-[#D8B4FE] text-[#7E22CE] text-[10px] font-bold hover:bg-[#F3E8FF] disabled:opacity-50 cursor-pointer"
                        title="Assign to Admin for Approval"
                      >
                        {(act as any).assigned_to_admin ? 'Assigned' : 'Assign Admin'}
                      </button>
                    </div>
                  </div>

                  {/* Staff, Date & Value Bar */}
                  <div className="grid grid-cols-2 gap-2 text-xs bg-[#FAF8F3] p-3 rounded-xl border border-[#E4DFD4]">
                    <div>
                      <span className="text-[10px] font-bold text-[#8A8479] uppercase block">Attended By</span>
                      <span className="font-bold text-[#1D1D1B]">{act.employee_name || 'Floor Staff'}</span>
                      <span className="text-[10px] text-[#536B8A] block font-mono">{act.employee_code || ''}</span>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-[#8A8479] uppercase block">Date & Value</span>
                      <span className="font-semibold text-[#1D1D1B] flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-[#8A8479]" />
                        {act.activity_date}
                      </span>
                      {act.product_value && act.product_value > 0 ? (
                        <span className="text-[11px] font-bold font-mono text-[#21845F]">
                          ₹{act.product_value.toLocaleString('en-IN')}
                        </span>
                      ) : (
                        <span className="text-[10px] text-[#8A8479]">—</span>
                      )}
                    </div>
                  </div>

                  {/* DOB & Anniversary */}
                  {(act.dob || act.anniversary) && (
                    <div className="flex items-center gap-3 text-xs flex-wrap">
                      {act.dob && (
                        <span className="text-[#B97855] font-semibold flex items-center gap-1">
                          <Gift className="w-3.5 h-3.5" /> DOB: {act.dob}
                        </span>
                      )}
                      {act.anniversary && (
                        <span className="text-[#C24141] font-semibold flex items-center gap-1">
                          <Heart className="w-3.5 h-3.5" /> Anniv: {act.anniversary}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Individual Customer Breakdown and Notes */}
                  {customerItems.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      {customerItems.map((item, idx) => (
                        <div
                          key={idx}
                          className="bg-white p-2 rounded-xl border border-[#E4DFD4] text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-[#536B8A]">
                              Customer #{idx + 1}: {item.name || 'Walk-in'}
                            </span>
                            <span className="text-[10px] font-bold text-[#8A8479] bg-[#FAF8F3] px-2 py-0.5 rounded-full border border-[#E4DFD4]">
                              {item.status}
                            </span>
                          </div>
                          {(item.has_scheme || item.has_google_review || item.has_customer_feedback) && (
                            <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                              {item.has_scheme && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A]">
                                  <Award className="w-3 h-3 text-[#D97706]" />
                                  <span>{item.scheme_name || 'Scheme Closed'}{item.scheme_amount ? ` (₹${item.scheme_amount})` : ''}</span>
                                </span>
                              )}
                              {item.has_google_review && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#EFF6FF] text-[#1E40AF] border border-[#BFDBFE]">
                                  <Star className="w-3 h-3 fill-[#F59E0B] text-[#F59E0B]" />
                                  <span>{item.google_review_rating || 5}★ Review</span>
                                </span>
                              )}
                              {item.has_customer_feedback && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#DCFCE7] text-[#166534] border border-[#86EFAC]">
                                  <MessageSquareHeart className="w-3 h-3 text-[#166534]" />
                                  <span>{item.feedback_rating || 5}★ Feedback</span>
                                </span>
                              )}
                            </div>
                          )}
                          {item.notes && (
                            <p className="text-[11px] text-[#525252] italic">
                              "{item.notes}"
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {act.notes && (
                    <div className="bg-[#FAF8F3] p-2.5 rounded-xl border border-[#E4DFD4]">
                      <span className="font-bold text-[#1D1D1B] block text-[10px] uppercase mb-0.5">General Remarks:</span>
                      <ActivityNotesDisplay notes={act.notes} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Desktop Table View (>= md) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-black border-b border-[#27272A] text-white uppercase font-bold text-[11px] tracking-wider">
                <tr className="divide-x divide-[#27272A]">
                  <th className="px-4 py-3.5 w-10 text-center">
                    <input
                      type="checkbox"
                      checked={isAllSelected}
                      ref={(el) => {
                        if (el) el.indeterminate = isSomeSelected;
                      }}
                      onChange={handleToggleSelectAll}
                      title="Select / Deselect all eligible customers"
                      className="w-4 h-4 rounded text-[#16A34A] border-[#C5D5E6] focus:ring-[#16A34A] cursor-pointer"
                    />
                  </th>
                  <th className="px-5 py-3.5">Date</th>
                  <th className="px-5 py-3.5">Customer Info</th>
                  <th className="px-5 py-3.5">Attended By (Staff)</th>
                  <th className="px-5 py-3.5">DOB & Anniversary</th>
                  <th className="px-5 py-3.5">Outcome Status</th>
                  <th className="px-5 py-3.5">Product Value (₹)</th>
                  <th className="px-5 py-3.5">Customer Notes & Inquiries</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D6D0C4] font-medium">
                {filteredActivities.map((act) => {
                  const customerItems = parseCustomerBreakdown(
                    act.breakdown,
                    act.customers_count || 1,
                    act.status,
                    act.customer_name,
                    act.phone_number,
                    act.dob,
                    act.anniversary,
                    act.product_value,
                    act.whatsapp_number,
                    act.visit_source,
                    act.visit_source_note
                  );

                  return (
                    <tr
                      key={act.id}
                      className={`divide-x divide-[#E6E1D6] align-top hover:bg-[#F0F4F8] transition-colors ${
                        selectedIds.has(act.id) ? 'bg-[#F0FDF4]/60' : ''
                      }`}
                    >
                      {/* Checkbox Selection */}
                      <td className="px-4 py-4 text-center">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(act.id)}
                          onChange={() => handleToggleSelectOne(act.id)}
                          disabled={!hasValidActivityPhone(act)}
                          title={
                            hasValidActivityPhone(act)
                              ? `Select ${act.customer_name || 'Customer'}`
                              : 'No valid phone number for WhatsApp'
                          }
                          className="w-4 h-4 rounded text-[#16A34A] border-[#C5D5E6] focus:ring-[#16A34A] cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                        />
                      </td>

                      {/* Date */}
                      <td className="px-5 py-4 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 font-bold text-[#1D1D1B]">
                          <Calendar className="w-3.5 h-3.5 text-[#8A8479]" />
                          <span>{act.activity_date}</span>
                        </div>
                      </td>

                      {/* Customer Details */}
                      <td className="px-5 py-4">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-[#1D1D1B]">
                              {act.customer_name || 'Walk-in Customer'}
                            </span>
                            {(act.customers_count || 1) > 1 && (
                              <span className="px-2 py-0.5 rounded-full bg-[#EDF2F7] border border-[#C5D5E6] text-[#536B8A] text-[10px] font-bold">
                                {act.customers_count} Cust
                              </span>
                            )}
                          </div>
                          {act.phone_number ? (
                            <div className="text-[11px] text-[#536B8A] flex items-center gap-2 font-mono flex-wrap">
                              <a href={`tel:${act.phone_number}`} className="flex items-center gap-1 hover:underline">
                                <Phone className="w-3 h-3 text-[#8A8479]" />
                                <span>{act.phone_number}</span>
                              </a>
                              {act.whatsapp_number && (
                                <span className="text-[10.5px] text-[#1E7E34] font-semibold">• WA: {act.whatsapp_number}</span>
                              )}
                            </div>
                          ) : act.whatsapp_number ? (
                            <span className="text-[11px] text-[#1E7E34] font-mono">WA: {act.whatsapp_number}</span>
                          ) : (
                            <span className="text-[11px] text-[#8A8479]">No phone provided</span>
                          )}
                          {act.visit_source && (
                            <div className="text-[10.5px] text-[#7E22CE] font-semibold pt-0.5">
                              Source: {act.visit_source === 'Direct Walkin' ? 'Direct Walk-in' : act.visit_source}
                            </div>
                          )}
                          {customerItems.some((i) => i.has_scheme || i.scheme_name) && (
                            <div className="flex items-center gap-1 flex-wrap pt-0.5">
                              {customerItems
                                .filter((i) => i.has_scheme || i.scheme_name)
                                .map((s, idx) => (
                                  <span
                                    key={idx}
                                    className="inline-flex items-center gap-1 px-2 py-0.2 rounded-full text-[10px] font-bold bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A]"
                                  >
                                    <Award className="w-2.5 h-2.5 text-[#D97706]" />
                                    <span>
                                      {s.scheme_name || 'Scheme Closed'}
                                      {s.scheme_amount ? ` (₹${Number(s.scheme_amount).toLocaleString('en-IN')})` : ''}
                                    </span>
                                  </span>
                                ))}
                            </div>
                          )}
                          {customerItems.some((i) => i.has_google_review || i.google_review_text) && (
                            <div className="flex items-center gap-1 flex-wrap pt-0.5">
                              {customerItems
                                .filter((i) => i.has_google_review || i.google_review_text)
                                .map((r, idx) => (
                                  <span
                                    key={idx}
                                    className="inline-flex items-center gap-1 px-2 py-0.2 rounded-full text-[10px] font-bold bg-[#EFF6FF] text-[#1E40AF] border border-[#BFDBFE]"
                                    title={r.google_review_text || undefined}
                                  >
                                    <Star className="w-2.5 h-2.5 fill-[#F59E0B] text-[#F59E0B]" />
                                    <span>{r.google_review_rating || 5}★ Review</span>
                                  </span>
                                ))}
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Attended By Staff */}
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-xl bg-[#EDF2F7] border border-[#C5D5E6] text-[#536B8A] flex items-center justify-center font-bold text-xs shrink-0">
                            {act.employee_name?.charAt(0) || 'S'}
                          </div>
                          <div>
                            <span className="font-bold text-[#1D1D1B] block">
                              {act.employee_name || 'Showroom Staff'}
                            </span>
                            <span className="font-mono text-[10px] text-[#536B8A]">
                              {act.employee_code || `ID #${act.employee_id}`}
                            </span>
                            {act.reviewed_by_name && (
                              <span className="inline-flex items-center gap-1 text-[9px] font-semibold text-[#166534] bg-[#F0FDF4] border border-[#BBF7D0] px-1.5 py-0.5 rounded-md mt-0.5 block w-fit">
                                <CheckCircle2 className="w-2.5 h-2.5 text-[#16A34A]" />
                                Approved by {act.reviewed_by_name}
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* DOB & Anniversary */}
                      <td className="px-5 py-4 whitespace-nowrap">
                        <div className="space-y-0.5 text-[11px]">
                          {act.dob ? (
                            <p className="text-[#B97855] font-semibold flex items-center gap-1">
                              <Gift className="w-3 h-3" />
                              <span>DOB: {act.dob}</span>
                            </p>
                          ) : null}
                          {act.anniversary ? (
                            <p className="text-[#C24141] font-semibold flex items-center gap-1">
                              <Heart className="w-3 h-3" />
                              <span>Anniv: {act.anniversary}</span>
                            </p>
                          ) : null}
                          {!act.dob && !act.anniversary && (
                            <span className="text-[#8A8479] text-[11px]">—</span>
                          )}
                        </div>
                      </td>

                      {/* Outcome Status & Multi-Customer Badges */}
                      <td className="px-5 py-4">
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {getStatusBadge(act.status)}
                            {act.approval_status === 'PENDING' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#FEF3C7] text-[#D97706] border border-[#FDE68A]">
                                <Clock className="w-2.5 h-2.5 text-[#D97706]" />
                                <span>Pending Approval</span>
                              </span>
                            ) : act.approval_status === 'REJECTED' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#FEE2E2] text-[#DC2626] border border-[#FECACA]">
                                <XCircle className="w-2.5 h-2.5 text-[#DC2626]" />
                                <span>Rejected</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#F0FDF4] text-[#166534] border border-[#BBF7D0]">
                                <CheckCircle2 className="w-2.5 h-2.5 text-[#16A34A]" />
                                <span>Approved</span>
                              </span>
                            )}
                          </div>
                          {customerItems.length > 1 && (
                            <div className="flex items-center gap-1 flex-wrap pt-0.5 max-w-xs">
                              {customerItems.map((item, i) => (
                                <span
                                  key={i}
                                  className="text-[9px] font-bold px-1.5 py-0.2 rounded-sm bg-[#FAF8F3] border border-[#E4DFD4] text-[#525252]"
                                  title={`${item.name || `Cust #${i + 1}`}: ${item.status} ${item.notes ? `(${item.notes})` : ''}`}
                                >
                                  #{i + 1}: {item.status}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Product Value (₹) */}
                      <td className="px-5 py-4 font-mono font-bold text-[#1D1D1B] whitespace-nowrap">
                        {act.product_value && act.product_value > 0 ? (
                          <span className="text-[#21845F]">
                            ₹{act.product_value.toLocaleString('en-IN')}
                          </span>
                        ) : (
                          <span className="text-[#8A8479] font-normal">—</span>
                        )}
                      </td>

                      {/* Customer Notes & Inquiries */}
                      <td className="px-5 py-4 max-w-xs">
                        <div className="space-y-1">
                          {/* Individual Customer Notes */}
                          {customerItems.some((c) => c.notes) ? (
                            customerItems
                              .filter((c) => c.notes)
                              .map((c, i) => (
                                <p key={i} className="text-xs text-[#525252] truncate">
                                  <span className="font-bold text-[#536B8A]">
                                    {c.name || `Cust #${c.id || i + 1}`}:
                                  </span>{' '}
                                  {c.notes}
                                </p>
                              ))
                          ) : (
                            <ActivityNotesDisplay
                              notes={act.notes}
                              truncate
                              emptyFallback={<span className="text-xs text-[#8A8479]">—</span>}
                            />
                          )}
                        </div>
                      </td>

                      {/* Action Buttons */}
                      <td className="px-5 py-4 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => setViewingActivity(act)}
                            className="p-2 rounded-xl text-[#5E5A52] hover:text-[#1D1D1B] hover:bg-[#FAF8F3] transition-colors cursor-pointer border border-transparent hover:border-[#E4DFD4]"
                            title="View Customer Details"
                          >
                            <Eye className="w-4 h-4" />
                          </button>

                          {String(act.status || '').toLowerCase() === 'advance paid' && (
                            <button
                              onClick={async () => {
                                try {
                                  await api.post(`/api/v1/customers/${act.id}/mark-sold`, {});
                                  success('Customer moved to Sold and WhatsApp updated.');
                                  fetchData();
                                } catch (err: any) {
                                  toastError(err?.response?.data?.detail || 'Failed to mark as Sold.');
                                }
                              }}
                              className="px-2.5 py-1.5 rounded-xl bg-[#E8F4EE] border border-[#86EFAC] text-[#15803D] text-[11px] font-bold hover:bg-[#DCFCE7] cursor-pointer"
                              title="Move Advance Paid to Sold"
                            >
                              Mark Sold
                            </button>
                          )}

                          <button
                            onClick={() => handleOpenSingleWhatsApp(act)}
                            disabled={!(act.whatsapp_number && act.whatsapp_number.trim().length >= 10) && !(act.phone_number && act.phone_number.trim().length >= 10)}
                            className="p-2 rounded-xl text-[#16A34A] hover:text-[#15803D] hover:bg-[#DCFCE7] transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                            title={
                              (act.whatsapp_number && act.whatsapp_number.trim().length >= 10) || (act.phone_number && act.phone_number.trim().length >= 10)
                                ? `Send WhatsApp Message to ${act.customer_name || 'Customer'}`
                                : 'No phone number provided'
                            }
                          >
                            <Send className="w-4 h-4" />
                          </button>

                          <button
                            onClick={async () => {
                              try {
                                await api.post(`/api/v1/customers/${act.id}/assign-admin`);
                                success('Customer log assigned to Admin.');
                                fetchData();
                              } catch {
                                toastError('Failed to assign to Admin.');
                              }
                            }}
                            disabled={Boolean((act as any).assigned_to_admin)}
                            className="px-2.5 py-1.5 rounded-xl bg-[#FAF5FF] border border-[#D8B4FE] text-[#7E22CE] text-[11px] font-bold hover:bg-[#F3E8FF] disabled:opacity-50 cursor-pointer"
                            title="Assign to Admin for Approval"
                          >
                            {(act as any).assigned_to_admin ? 'Assigned' : 'Assign Admin'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit Customer Activity Modal */}
            {/* Customer Activity View Details Modal */}
      {viewingActivity && (
        <CustomerActivityViewModal
          isOpen={Boolean(viewingActivity)}
          onClose={() => setViewingActivity(null)}
          activity={viewingActivity}
        />
      )}

      {showAddModal && (
        <CustomerActivityModal
          isOpen={showAddModal}
          onClose={() => {
            setShowAddModal(false);
            setEditingActivity(null);
          }}
          onSaved={fetchData}
          initialData={editingActivity}
          employeesList={employees}
        />
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <ConfirmDialog
          isOpen={Boolean(deleteTarget)}
          onClose={() => setDeleteTarget(null)}
          onConfirm={handleDelete}
          title="Delete Customer Activity Record"
          message={`Are you sure you want to delete the customer activity record for ${deleteTarget.customer_name || 'Customer Walk-in'
            } on ${deleteTarget.activity_date}? This action cannot be undone.`}
          confirmText="Delete Activity"
          variant="danger"
          isLoading={isDeleting}
        />
      )}

      {/* Send WhatsApp Modal */}
      {isWhatsAppModalOpen && (
        <SendWhatsAppModal
          isOpen={isWhatsAppModalOpen}
          onClose={() => setIsWhatsAppModalOpen(false)}
          recipients={whatsAppRecipients}
          onSuccess={() => setSelectedIds(new Set())}
        />
      )}
    </div>
  );
};
