import React, { useMemo, useState } from 'react';
import {
  Award,
  CalendarDays,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  IndianRupee,
  RefreshCw,
  Shirt,
  Sparkles,
  TrendingUp,
  UserCheck,
  AlertTriangle,
  XCircle,
  X,
  Building2,
  Phone,
  Mail,
  Calendar,
  Edit2,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
  PieChart,
  Pie,
  ComposedChart,
  Area,
} from 'recharts';
import { AttireRecord, FormMedia } from '../../../types';
import { getMediaUrl, triggerFileDownload } from '../../../utils/media';
import api from '../../../api/client';
import { useToast } from '../../../context/ToastContext';

export interface EmployeePerformanceData {
  employee: {
    id: number;
    employee_code: string;
    full_name: string;
    designation: string;
    department: string;
    phone: string;
    email: string;
    date_of_joining: string | null;
    branch_name: string;
    branch_code: string;
    profile_photo_url: string | null;
    status: string;
  };
  overall_score: number;
  grade: string;
  grade_color: 'emerald' | 'gold' | 'blue' | 'amber' | 'rose' | string;
  components: Array<{
    key: string;
    label: string;
    weight: number;
    score: number;
    weighted_contribution: number;
  }>;
  sales: {
    total_sales_value: number;
    monthly_sales_value: number;
    sold_count: number;
    monthly_sold_count: number;
    exchange_count: number;
    total_activities: number;
    approved_activities: number;
    pending_activities: number;
    total_customers_handled: number;
    converted_customers: number;
    conversion_rate: number;
    total_calls: number;
    completed_calls: number;
  };
  points: {
    total_points: number;
    scheme_points: number;
    conversion_points: number;
    google_review_points: number;
    video_review_points: number;
    feedback_points: number;
    pending_points: number;
  };
  leaves: {
    total_requests: number;
    approved_leaves: number;
    pending_leaves: number;
    rejected_leaves: number;
    total_approved_days: number;
    month_leave_days: number;
    month_pending_leaves?: number;
    monthly_quota?: number;
    month_remaining_leaves?: number;
    year_leave_days: number;
  };
  attire: {
    total_checks: number;
    proper_count: number;
    attention_count: number;
    not_proper_count: number;
    compliance_rate: number;
    latest_status: string | null;
    latest_date: string | null;
    latest_notes: string | null;
  };
  forms_count: number;
  monthly_trend: Array<{
    month_key: string;
    label: string;
    sales_value: number;
    sold_count: number;
    activities: number;
    leave_days: number;
    attire_proper: number;
    attire_total: number;
  }>;
}

interface EmployeeProfileTabProps {
  performance: EmployeePerformanceData | null;
  attireRecords: AttireRecord[];
  uploadedForms: FormMedia[];
  isLoading: boolean;
  onRefresh: () => void;
}

const COMPONENT_COLORS: Record<string, string> = {
  sales: '#21845F',
  points: '#C6A45C',
  leaves: '#526F91',
  attire: '#B97855',
};

const formatCurrency = (val: number) => {
  if (!Number.isFinite(val)) return '₹0';
  if (val >= 100000) return `₹${(val / 100000).toFixed(2)}L`;
  if (val >= 1000) return `₹${val.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
  return `₹${Math.round(val)}`;
};

const formatFileSize = (bytes?: number) => {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

const formatDateShort = (raw?: string | null) => {
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

const getGradeBadgeClasses = (color: string) => {
  switch (color) {
    case 'emerald':
      return {
        badge: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40',
        ring: '#34D399',
        pill: 'bg-[#E8F4EE] text-[#166534] border-[#C5E3D5]',
      };
    case 'gold':
      return {
        badge: 'bg-[#C6A45C]/25 text-[#F2D897] border-[#E5C378]/40',
        ring: '#E5C378',
        pill: 'bg-[#F4EEDC] text-[#7D5E1E] border-[#DFCFA6]',
      };
    case 'blue':
      return {
        badge: 'bg-sky-500/20 text-sky-300 border-sky-400/40',
        ring: '#60A5FA',
        pill: 'bg-[#EDF3F9] text-[#2F4F73] border-[#C6D5E6]',
      };
    case 'amber':
      return {
        badge: 'bg-amber-500/20 text-amber-300 border-amber-400/40',
        ring: '#FBBF24',
        pill: 'bg-amber-50 text-amber-800 border-amber-200',
      };
    default:
      return {
        badge: 'bg-rose-500/20 text-rose-300 border-rose-400/40',
        ring: '#FB7185',
        pill: 'bg-rose-50 text-rose-700 border-rose-200',
      };
  }
};

const getAttireBadge = (status?: string | null) => {
  const s = (status || '').toLowerCase();
  if (s.includes('not')) {
    return {
      cls: 'bg-rose-50 text-rose-700 border-rose-200',
      icon: XCircle,
      label: status || 'Not Proper',
    };
  }
  if (s.includes('attention') || s.includes('need')) {
    return {
      cls: 'bg-amber-50 text-amber-800 border-amber-200',
      icon: AlertTriangle,
      label: status || 'Needs Attention',
    };
  }
  return {
    cls: 'bg-[#E8F4EE] text-[#166534] border-[#C5E3D5]',
    icon: CheckCircle2,
    label: status || 'Proper',
  };
};

export const EmployeeProfileTab: React.FC<EmployeeProfileTabProps> = ({
  performance,
  attireRecords,
  uploadedForms,
  isLoading,
  onRefresh,
}) => {
  const { success, error: toastError } = useToast();
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState<string>('');
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  const openEditProfile = () => {
    setEditName(performance?.employee.full_name || '');
    setEditPhone(performance?.employee.phone || '');
    setEditEmail(performance?.employee.email || '');
    setIsEditOpen(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editName.trim()) {
      toastError('Full name is required.');
      return;
    }
    try {
      setIsSavingProfile(true);
      await api.put('/api/v1/employee/profile', {
        full_name: editName.trim(),
        phone: editPhone.trim(),
        email: editEmail.trim(),
      });
      success('Profile updated successfully.');
      setIsEditOpen(false);
      onRefresh();
    } catch (err: any) {
      toastError(err?.response?.data?.detail || 'Failed to update profile.');
    } finally {
      setIsSavingProfile(false);
    }
  };

  const pointsBreakdownData = useMemo(() => {
    if (!performance) return [];
    const items = [
      { name: 'Schemes', value: performance.points.scheme_points, color: '#C6A45C' },
      { name: 'Sales & Conv.', value: performance.points.conversion_points, color: '#21845F' },
      { name: 'Google Reviews', value: performance.points.google_review_points, color: '#526F91' },
      { name: 'Video Reviews', value: performance.points.video_review_points, color: '#B97855' },
      { name: 'Feedback', value: performance.points.feedback_points, color: '#8A8479' },
    ];
    return items.filter((item) => item.value > 0);
  }, [performance]);

  if (isLoading && !performance) {
    return (
      <div className="py-20 flex flex-col items-center justify-center bg-white border border-[#E4DFD4] rounded-3xl">
        <RefreshCw className="w-6 h-6 animate-spin text-[#C6A45C]" />
        <span className="text-xs font-bold text-[#8A8479] mt-2">
          Calculating your profile &amp; performance score...
        </span>
      </div>
    );
  }

  const score = performance?.overall_score ?? 0;
  const grade = performance?.grade ?? 'Developing';
  const gradeStyles = getGradeBadgeClasses(performance?.grade_color ?? 'gold');

  // SVG Radial Gauge geometry
  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  const clampedScore = Math.max(0, Math.min(100, score));
  const strokeDashoffset = circumference - (clampedScore / 100) * circumference;

  const openPreview = (url: string, title: string) => {
    setPreviewUrl(getMediaUrl(url));
    setPreviewTitle(title);
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Edit Profile Modal (Employee Self-Service: Name, Phone, Email) */}
      {isEditOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-md w-full p-5 sm:p-6 shadow-2xl border border-[#E4DFD4] space-y-4 text-[#1D1D1B]">
            <div className="flex items-center justify-between gap-2 border-b border-[#EFEBE1] pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-[#FEF3C7] text-[#B45309] flex items-center justify-center">
                  <Edit2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold">Edit My Profile</h3>
                  <p className="text-[11px] text-[#6B6559]">Update your name, phone number, and email</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsEditOpen(false)}
                className="p-1.5 rounded-lg text-[#8A8479] hover:text-[#1D1D1B] hover:bg-[#FAF8F3] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-[#1D1D1B] mb-1">Full Name</label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  required
                  placeholder="Enter your full name"
                  className="w-full px-3 py-2 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3] text-xs font-semibold focus:outline-none focus:border-[#C6A45C]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#1D1D1B] mb-1">Phone Number</label>
                <input
                  type="tel"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  placeholder="Enter phone number"
                  className="w-full px-3 py-2 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3] text-xs font-mono font-semibold focus:outline-none focus:border-[#C6A45C]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#1D1D1B] mb-1">Email Address</label>
                <input
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  placeholder="Enter email address"
                  className="w-full px-3 py-2 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3] text-xs font-semibold focus:outline-none focus:border-[#C6A45C]"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsEditOpen(false)}
                  className="px-4 py-2 rounded-xl bg-[#FAF8F3] border border-[#E4DFD4] text-xs font-bold text-[#6B6559] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingProfile}
                  className="px-4 py-2 rounded-xl bg-[#18181B] hover:bg-[#27272A] disabled:opacity-50 text-[#E5C378] text-xs font-bold cursor-pointer"
                >
                  {isSavingProfile ? 'Updating...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 1. Hero Profile & Overall Performance Score */}
      <div className="relative overflow-hidden bg-linear-to-br from-[#18181B] via-[#27272A] to-[#1E293B] border border-[#3F3F46] rounded-2xl sm:rounded-3xl p-4 sm:p-7 lg:p-8 text-white shadow-sm">
        <div className="pointer-events-none absolute -top-20 -right-14 w-64 h-64 rounded-full bg-[#C6A45C]/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-20 -left-16 w-64 h-64 rounded-full bg-[#526F91]/20 blur-3xl" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5 sm:gap-6">
          {/* Employee Identity */}
          <div className="flex items-start sm:items-center gap-3.5 sm:gap-4 min-w-0">
            <div className="w-14 h-14 sm:w-20 sm:h-20 rounded-2xl bg-[#27272A] border border-[#C6A45C]/60 flex items-center justify-center text-[#E5C378] font-black text-xl sm:text-3xl shrink-0 shadow-inner overflow-hidden">
              {performance?.employee.profile_photo_url ? (
                <img
                  src={getMediaUrl(performance.employee.profile_photo_url)}
                  alt={performance.employee.full_name}
                  className="w-full h-full object-cover"
                />
              ) : (
                performance?.employee.full_name?.charAt(0) || 'E'
              )}
            </div>

            <div className="min-w-0 space-y-1 sm:space-y-1.5 flex-1">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <span className="px-2 sm:px-2.5 py-0.5 rounded-full text-[9px] sm:text-[10px] font-mono font-bold uppercase tracking-wider bg-[#3F3F46] text-[#E5C378] border border-[#52525B]">
                  {performance?.employee.employee_code || 'STAFF'}
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-0.5 rounded-full text-[9px] sm:text-[10px] font-black uppercase tracking-wider border ${gradeStyles.badge}`}
                >
                  <Sparkles className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                  {grade} Performance
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                <h2 className="text-xl sm:text-3xl font-black tracking-tight break-words leading-tight">
                  {performance?.employee.full_name || 'Employee Profile'}
                </h2>
                <button
                  type="button"
                  onClick={openEditProfile}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-[#E5C378] text-[11px] font-bold transition-colors cursor-pointer"
                  title="Edit Name, Phone & Email"
                >
                  <Edit2 className="w-3 h-3" />
                  <span>Edit Profile</span>
                </button>
              </div>
              <p className="text-xs sm:text-sm text-[#D4D4D8] font-medium">
                {performance?.employee.designation} • {performance?.employee.department}
              </p>

              <div className="flex flex-wrap items-center gap-x-3 sm:gap-x-4 gap-y-1 pt-1 text-[10px] sm:text-[11px] text-[#A1A1AA]">
                <span className="inline-flex items-center gap-1">
                  <Building2 className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#E5C378] shrink-0" />
                  <span className="truncate max-w-[180px] sm:max-w-none">{performance?.employee.branch_name}</span>
                </span>
                {performance?.employee.phone && (
                  <span className="inline-flex items-center gap-1">
                    <Phone className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#E5C378] shrink-0" />
                    {performance.employee.phone}
                  </span>
                )}
                {performance?.employee.email && (
                  <span className="inline-flex items-center gap-1 min-w-0">
                    <Mail className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#E5C378] shrink-0" />
                    <span className="break-all sm:break-normal">{performance.employee.email}</span>
                  </span>
                )}
                {performance?.employee.date_of_joining && (
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#E5C378] shrink-0" />
                    Joined {formatDateShort(performance.employee.date_of_joining)}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Radial Overall Score Gauge + Refresh */}
          <div className="flex items-center justify-center sm:justify-between lg:justify-end gap-4 pt-3 lg:pt-0 border-t border-white/10 lg:border-t-0 shrink-0">
            <div className="flex items-center gap-4">
              <div className="relative w-28 h-28 sm:w-36 sm:h-36 flex items-center justify-center shrink-0">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 140 140">
                  <circle
                    cx="70"
                    cy="70"
                    r={radius}
                    fill="none"
                    stroke="rgba(255,255,255,0.12)"
                    strokeWidth="12"
                  />
                  <circle
                    cx="70"
                    cy="70"
                    r={radius}
                    fill="none"
                    stroke={gradeStyles.ring}
                    strokeWidth="12"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={strokeDashoffset}
                    className="transition-all duration-700 ease-out"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-widest text-[#A1A1AA]">
                    Score
                  </span>
                  <span className="text-2xl sm:text-3xl font-black font-mono leading-none mt-0.5 text-white">
                    {score.toFixed(0)}
                  </span>
                  <span className="text-[9px] sm:text-[10px] font-semibold text-[#D4D4D8] mt-0.5">
                    out of 100
                  </span>
                </div>
              </div>
              <div className="sm:hidden text-left space-y-1">
                <div className="text-xs font-extrabold uppercase tracking-wider text-[#E5C378]">
                  Overall Rating
                </div>
                <div className="text-sm font-black text-white">{grade}</div>
                <div className="text-[10px] text-[#A1A1AA] max-w-[140px]">
                  Calculated from sales, points, leaves &amp; attire checks.
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onRefresh}
              className="hidden sm:inline-flex p-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white transition-colors cursor-pointer"
              title="Refresh profile & performance"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </div>

      {/* 2. 4 Core KPI Summary Cards (Sales, Points, Leaves, Attire) */}
      <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* Sales & Conversions */}
        <div className="bg-white border border-[#E4DFD4] rounded-2xl p-5 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#6B6559]">
              Sales &amp; Conversions
            </span>
            <div className="w-8 h-8 rounded-xl bg-[#E8F4EE] border border-[#C5E3D5] text-[#21845F] flex items-center justify-center">
              <IndianRupee className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-[#1D1D1B] font-mono">
            {formatCurrency(performance?.sales.total_sales_value ?? 0)}
          </div>
          <div className="flex items-center justify-between text-[11px] text-[#6B6559] pt-1 border-t border-[#F0ECE3]">
            <span>
              <strong className="text-[#1D1D1B]">{performance?.sales.sold_count ?? 0}</strong> sold •{' '}
              <strong className="text-[#1D1D1B]">{performance?.sales.exchange_count ?? 0}</strong> exch
            </span>
            <span className="font-bold text-[#21845F]">
              {performance?.sales.conversion_rate ?? 0}% conv
            </span>
          </div>
        </div>

        {/* Points Earned */}
        <div className="bg-white border border-[#E4DFD4] rounded-2xl p-5 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#6B6559]">
              Points Earned
            </span>
            <div className="w-8 h-8 rounded-xl bg-[#F4EEDC] border border-[#DFCFA6] text-[#9A782F] flex items-center justify-center">
              <Award className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-[#1D1D1B] font-mono">
            {performance?.points.total_points ?? 0}{' '}
            <span className="text-xs font-bold text-[#8A8479]">pts</span>
          </div>
          <div className="flex items-center justify-between text-[11px] text-[#6B6559] pt-1 border-t border-[#F0ECE3]">
            <span>
              <strong className="text-[#1D1D1B]">{performance?.points.scheme_points ?? 0}</strong> scheme
            </span>
            <span>
              <strong className="text-[#1D1D1B]">{performance?.points.conversion_points ?? 0}</strong> sales/conv
            </span>
          </div>
        </div>

        {/* Leaves & Attendance */}
        <div className="bg-white border border-[#E4DFD4] rounded-2xl p-5 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#6B6559]">
              Leaves Summary
            </span>
            <div className="w-8 h-8 rounded-xl bg-[#EDF3F9] border border-[#C6D5E6] text-[#526F91] flex items-center justify-center">
              <CalendarDays className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-[#1D1D1B] font-mono">
            {performance?.leaves.month_leave_days ?? 0} / {performance?.leaves.monthly_quota ?? 1}{' '}
            <span className="text-xs font-bold text-[#8A8479]">this month</span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-[#6B6559] pt-1 border-t border-[#F0ECE3]">
            <span>
              <strong className="text-[#21845F]">
                {performance?.leaves.month_remaining_leaves ??
                  Math.max(0, 1 - (performance?.leaves.month_leave_days ?? 0))}
              </strong>{' '}
              left
            </span>
            <span className="font-bold text-[#D97706]">
              {performance?.leaves.month_pending_leaves ?? performance?.leaves.pending_leaves ?? 0} pending
            </span>
          </div>
        </div>

        {/* Attire Compliance */}
        <div className="bg-white border border-[#E4DFD4] rounded-2xl p-5 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#6B6559]">
              Attire Compliance
            </span>
            <div className="w-8 h-8 rounded-xl bg-[#FAF1EC] border border-[#ECCFC0] text-[#B97855] flex items-center justify-center">
              <Shirt className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-[#1D1D1B] font-mono">
            {(performance?.attire.compliance_rate ?? 100).toFixed(0)}%
          </div>
          <div className="flex items-center justify-between text-[11px] text-[#6B6559] pt-1 border-t border-[#F0ECE3]">
            <span>
              <strong className="text-[#1D1D1B]">{performance?.attire.proper_count ?? 0}</strong>/
              {performance?.attire.total_checks ?? 0} proper
            </span>
            <span className="font-bold text-[#B97855] truncate max-w-[110px]">
              {performance?.attire.latest_status || 'No checks yet'}
            </span>
          </div>
        </div>
      </div>

      {/* 3. Visual Analytics Section */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Weighted Performance Breakdown Chart */}
        <div className="lg:col-span-5 bg-white border border-[#E4DFD4] rounded-3xl p-5 sm:p-6 shadow-xs flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-black text-[#1D1D1B] flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-[#C6A45C]" />
                Score Breakdown
              </h3>
              <p className="text-[11px] text-[#6B6559]">
                Weighted contribution across all 4 performance pillars
              </p>
            </div>
          </div>

          <div className="h-52 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={performance?.components ?? []}
                layout="vertical"
                margin={{ top: 4, right: 12, left: 0, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#EFEAE0" horizontal={false} />
                <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 10, fill: '#6B6559' }} />
                <YAxis
                  type="category"
                  dataKey="label"
                  width={96}
                  tick={{ fontSize: 10, fill: '#1D1D1B', fontWeight: 600 }}
                />
                <Tooltip
                  formatter={(value: any) => [`${Number(value).toFixed(1)} / 100`, 'Score']}
                  contentStyle={{
                    backgroundColor: '#18181B',
                    border: '1px solid #3F3F46',
                    borderRadius: '12px',
                    color: '#FFFFFF',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="score" radius={[0, 8, 8, 0]} barSize={20}>
                  {(performance?.components ?? []).map((entry) => (
                    <Cell key={entry.key} fill={COMPONENT_COLORS[entry.key] || '#C6A45C'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="grid grid-cols-2 gap-2.5 mt-4 pt-4 border-t border-[#F0ECE3]">
            {(performance?.components ?? []).map((comp) => (
              <div
                key={comp.key}
                className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#FAF8F3] border border-[#EAE4D7]"
              >
                <div className="min-w-0">
                  <div className="text-[10px] font-bold text-[#6B6559] truncate">
                    {comp.label} ({comp.weight}%)
                  </div>
                  <div className="text-xs font-black font-mono text-[#1D1D1B]">
                    +{comp.weighted_contribution.toFixed(1)} pts
                  </div>
                </div>
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: COMPONENT_COLORS[comp.key] || '#C6A45C' }}
                />
              </div>
            ))}
          </div>
        </div>

        {/* 6-Month Sales & Activity Trend Chart */}
        <div className="lg:col-span-7 bg-white border border-[#E4DFD4] rounded-3xl p-5 sm:p-6 shadow-xs flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-black text-[#1D1D1B] flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-[#21845F]" />
                6-Month Performance Trend
              </h3>
              <p className="text-[11px] text-[#6B6559]">
                Monthly approved sales value and customer conversions
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-[#E8F4EE] text-[#21845F] border border-[#C5E3D5]">
              {performance?.sales.monthly_sold_count ?? 0} sold (30d)
            </span>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={performance?.monthly_trend ?? []}
                margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="empSalesFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#21845F" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#21845F" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#EFEAE0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#6B6559' }} />
                <YAxis
                  yAxisId="left"
                  tick={{ fontSize: 10, fill: '#6B6559' }}
                  tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : `${v}`)}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  allowDecimals={false}
                  tick={{ fontSize: 10, fill: '#9A782F' }}
                />
                <Tooltip
                  formatter={(value: any, name: any) => {
                    if (name === 'sales_value') return [formatCurrency(Number(value)), 'Sales Value'];
                    if (name === 'sold_count') return [value, 'Conversions'];
                    if (name === 'leave_days') return [value, 'Leave Days'];
                    return [value, name];
                  }}
                  contentStyle={{
                    backgroundColor: '#18181B',
                    border: '1px solid #3F3F46',
                    borderRadius: '12px',
                    color: '#FFFFFF',
                    fontSize: '12px',
                  }}
                />
                <Area
                  yAxisId="left"
                  type="monotone"
                  dataKey="sales_value"
                  stroke="#21845F"
                  strokeWidth={2.5}
                  fill="url(#empSalesFill)"
                />
                <Bar yAxisId="right" dataKey="sold_count" fill="#C6A45C" radius={[6, 6, 0, 0]} barSize={18} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          <div className="flex flex-wrap items-center gap-4 mt-3 text-[11px] font-semibold text-[#6B6559]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-1.5 rounded-full bg-[#21845F]" />
              Sales Value (₹)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#C6A45C]" />
              Conversions / Sold
            </span>
            <span className="ml-auto font-mono text-[10px] text-[#8A8479]">
              Calls completed: {performance?.sales.completed_calls ?? 0}/{performance?.sales.total_calls ?? 0}
            </span>
          </div>
        </div>
      </div>

      {/* 4. Points Distribution + Attire Check Updates */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Points Mix Donut */}
        <div className="lg:col-span-4 bg-white border border-[#E4DFD4] rounded-3xl p-5 sm:p-6 shadow-xs flex flex-col">
          <h3 className="text-base font-black text-[#1D1D1B] flex items-center gap-2">
            <Award className="w-4 h-4 text-[#C6A45C]" />
            Points Mix
          </h3>
          <p className="text-[11px] text-[#6B6559] mb-3">
            Where your earned points come from
          </p>

          {pointsBreakdownData.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-8 text-center">
              <div className="w-11 h-11 rounded-2xl bg-[#FAF8F3] border border-[#E4DFD4] flex items-center justify-center text-[#8A8479] mb-2">
                <Award className="w-5 h-5" />
              </div>
              <p className="text-xs font-bold text-[#1D1D1B]">No Points Recorded Yet</p>
              <p className="text-[11px] text-[#8A8479] max-w-[200px] mt-0.5">
                Approved scheme closures &amp; sold conversions will appear here.
              </p>
            </div>
          ) : (
            <>
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pointsBreakdownData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={44}
                      outerRadius={68}
                      paddingAngle={3}
                    >
                      {pointsBreakdownData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val: any) => [`${val} pts`, 'Earned']}
                      contentStyle={{
                        backgroundColor: '#18181B',
                        border: '1px solid #3F3F46',
                        borderRadius: '10px',
                        color: '#FFFFFF',
                        fontSize: '12px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-1.5 mt-2">
                {pointsBreakdownData.map((item) => (
                  <div
                    key={item.name}
                    className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-[#FAF8F3]"
                  >
                    <span className="inline-flex items-center gap-2 font-semibold text-[#4B473F]">
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: item.color }}
                      />
                      {item.name}
                    </span>
                    <span className="font-mono font-black text-[#1D1D1B]">{item.value} pts</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Attire Check Updates Section */}
        <div className="lg:col-span-8 bg-white border border-[#E4DFD4] rounded-3xl p-5 sm:p-6 shadow-xs flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-base font-black text-[#1D1D1B] flex items-center gap-2">
                <Shirt className="w-4 h-4 text-[#B97855]" />
                Attire Check Updates
              </h3>
              <p className="text-[11px] text-[#6B6559]">
                Latest dress code &amp; grooming inspections recorded by your manager
              </p>
            </div>
            <div className="flex items-center gap-1.5 text-[10px] font-bold">
              <span className="px-2 py-0.5 rounded-full bg-[#E8F4EE] text-[#166534] border border-[#C5E3D5]">
                {performance?.attire.proper_count ?? 0} Proper
              </span>
              <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                {performance?.attire.attention_count ?? 0} Attention
              </span>
              <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                {performance?.attire.not_proper_count ?? 0} Not Proper
              </span>
            </div>
          </div>

          {attireRecords.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-10 bg-[#FAF8F3] border border-dashed border-[#E4DFD4] rounded-2xl text-center px-4">
              <Shirt className="w-7 h-7 text-[#B97855]/70 mb-2" />
              <p className="text-xs font-bold text-[#1D1D1B]">No Attire Check Updates Yet</p>
              <p className="text-[11px] text-[#8A8479] max-w-xs mt-0.5">
                Whenever your Showroom Manager logs an attire check, it will appear right here.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
              {attireRecords.map((rec) => {
                const badge = getAttireBadge(rec.status);
                const StatusIcon = badge.icon;
                return (
                  <div
                    key={rec.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3.5 rounded-2xl bg-[#FAF8F3] border border-[#EAE4D7] hover:border-[#C6A45C]/60 transition-colors"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wide border ${badge.cls}`}
                        >
                          <StatusIcon className="w-3 h-3" />
                          {badge.label}
                        </span>
                        <span className="text-[11px] font-mono font-bold text-[#6B6559]">
                          {formatDateShort(rec.check_date)}
                        </span>
                      </div>
                      <p className="text-xs text-[#4B473F] leading-relaxed">
                        {rec.notes?.trim() ? rec.notes : 'No remarks added by manager.'}
                      </p>
                    </div>
                    {rec.image_url && (
                      <button
                        type="button"
                        onClick={() => openPreview(rec.image_url!, `Attire Check • ${formatDateShort(rec.check_date)}`)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-[#E4DFD4] hover:border-[#B97855] text-xs font-bold text-[#1D1D1B] cursor-pointer shrink-0 self-start sm:self-center"
                      >
                        <Eye className="w-3.5 h-3.5 text-[#B97855]" />
                        View Photo
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* 5. Uploaded Forms Section (Synced from Manager Dashboard's Upload Forms) */}
      <div className="bg-white border border-[#E4DFD4] rounded-3xl p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base sm:text-lg font-black text-[#1D1D1B] flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#526F91]" />
              Uploaded Forms &amp; Documents
            </h3>
            <p className="text-[11px] text-[#6B6559]">
              Forms and documents uploaded for you by your Showroom Manager
            </p>
          </div>
          <span className="px-3 py-1 rounded-full bg-[#EDF3F9] border border-[#C6D5E6] text-[#2F4F73] text-[11px] font-bold self-start sm:self-auto">
            {uploadedForms.length} {uploadedForms.length === 1 ? 'File' : 'Files'}
          </span>
        </div>

        {uploadedForms.length === 0 ? (
          <div className="py-10 bg-[#FAF8F3] border border-dashed border-[#E4DFD4] rounded-2xl text-center px-4">
            <FileText className="w-7 h-7 text-[#526F91]/60 mx-auto mb-2" />
            <p className="text-xs font-bold text-[#1D1D1B]">No Uploaded Forms Yet</p>
            <p className="text-[11px] text-[#8A8479] max-w-sm mx-auto mt-0.5">
              Forms uploaded for your profile in the Manager Dashboard will automatically appear here for viewing and download.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {uploadedForms.map((form) => {
              const fullUrl = getMediaUrl(form.file_url);
              const isImage =
                (form.mime_type || '').startsWith('image/') ||
                /\.(jpe?g|png|webp|gif)$/i.test(form.file_url || '');

              return (
                <div
                  key={form.id}
                  className="bg-[#FAF8F3] border border-[#EAE4D7] hover:border-[#526F91] rounded-2xl overflow-hidden flex flex-col transition-all shadow-2xs hover:shadow-sm"
                >
                  {isImage ? (
                    <button
                      type="button"
                      onClick={() => openPreview(form.file_url, form.form_type)}
                      className="relative h-40 w-full bg-[#EFEAE0] overflow-hidden cursor-pointer group"
                    >
                      <img
                        src={fullUrl}
                        alt={form.form_type}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-black/85 text-[#E5C378] border border-white/10 backdrop-blur-xs">
                        {form.form_type}
                      </span>
                    </button>
                  ) : (
                    <div className="h-28 w-full bg-[#EDF3F9] flex flex-col items-center justify-center px-3 text-center">
                      <FileText className="w-8 h-8 text-[#526F91]" />
                      <span className="mt-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-white text-[#2F4F73] border border-[#C6D5E6]">
                        {form.form_type}
                      </span>
                    </div>
                  )}

                  <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-[#6B6559]">
                        <span>{formatDateShort(form.upload_date || form.created_at)}</span>
                        <span>{formatFileSize(form.file_size)}</span>
                      </div>
                      <p className="text-xs font-semibold text-[#1D1D1B] line-clamp-2">
                        {form.notes?.trim() || form.form_type}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 pt-2 border-t border-[#E4DFD4]">
                      <button
                        type="button"
                        onClick={() => openPreview(form.file_url, form.form_type)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white hover:bg-[#1D1D1B] hover:text-white border border-[#E4DFD4] text-[11px] font-bold text-[#1D1D1B] transition-colors cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        View
                      </button>
                      <button
                        type="button"
                        onClick={() => triggerFileDownload(fullUrl, `${form.form_type.replace(/\s+/g, '_')}_${form.id}`)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#526F91] hover:bg-[#415975] text-white text-[11px] font-bold transition-colors cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Download
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Image / Document Preview Lightbox */}
      {previewUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPreviewUrl(null)}
        >
          <div
            className="relative bg-white rounded-3xl max-w-3xl w-full overflow-hidden shadow-2xl border border-[#E4DFD4]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 bg-black text-white">
              <span className="text-sm font-bold truncate pr-4">{previewTitle}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => triggerFileDownload(previewUrl, previewTitle.replace(/\s+/g, '_'))}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-[#C6A45C] text-[#18181B] text-xs font-bold cursor-pointer hover:bg-[#D7B66E]"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewUrl(null)}
                  className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-4 bg-[#FAF8F3] flex items-center justify-center max-h-[78vh] overflow-auto">
              <img
                src={previewUrl}
                alt={previewTitle}
                className="max-h-[72vh] w-auto rounded-xl object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
