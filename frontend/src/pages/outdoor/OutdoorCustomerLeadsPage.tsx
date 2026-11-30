import React, { useEffect, useState, useMemo } from 'react';
import {
  Compass,
  Search,
  Filter,
  Download,
  Calendar,
  Phone,
  User,
  Heart,
  Cake,
  IndianRupee,
  CheckCircle2,
  Clock,
  Sparkles,
  Award,
  Star,
  MapPin,
  RotateCcw,
  Plus,
  Edit2,
  Trash2,
  Users,
  ShieldCheck,
  Building2,
  Gem,
  MessageSquareHeart,
  Video,
  Eye,
  Camera,
  Bell,
  FileText,
  Check,
  Loader2,
  MessageSquare,
} from 'lucide-react';
import { OutdoorMarketingCustomer, Employee } from '../../types';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { EmptyState } from '../../components/ui/EmptyState';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { getMediaUrl } from '../../utils/media';
import api from '../../api/client';

export const OutdoorCustomerLeadsPage: React.FC = () => {
  const { user, selectedBranch } = useAuth();
  const isAdmin = (user?.role || '').toUpperCase() === 'SUPER_ADMIN';
  const { success, error: toastError } = useToast();

  const [customers, setCustomers] = useState<OutdoorMarketingCustomer[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Filters
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [selectedEmpFilter, setSelectedEmpFilter] = useState<string>('all');
  const [selectedAreaFilter, setSelectedAreaFilter] = useState<string>('all');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<string>('all');
  const [reviewFilter, setReviewFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<string>('all');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');

  // Modals & Action States
  const [showAddModal, setShowAddModal] = useState<boolean>(false);
  const [editingCustomer, setEditingCustomer] = useState<OutdoorMarketingCustomer | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<OutdoorMarketingCustomer | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [previewProofUrl, setPreviewProofUrl] = useState<string | null>(null);
  const [uploadingProofKey, setUploadingProofKey] = useState<string | null>(null);

  // Form State
  const [formData, setFormData] = useState<{
    customer_name: string;
    phone: string;
    dob: string;
    anniversary_date: string;
    marketing_employee_id: string;
    area_name: string;
    status: string;
    interested_gold: boolean;
    interested_diamond: boolean;
    interested_silver: boolean;
    has_google_review: boolean;
    google_review_rating: number;
    google_review_text: string;
    google_review_screenshot: string;
    has_video_review: boolean;
    video_review_title: string;
    video_review_url: string;
    video_review_proof: string;
    has_customer_feedback: boolean;
    feedback_rating: number;
    feedback_text: string;
    customer_feedback_proof: string;
    date: string;
    notes: string;
    note_notification_date: string;
  }>({
    customer_name: '',
    phone: '',
    dob: '',
    anniversary_date: '',
    marketing_employee_id: '',
    area_name: '',
    status: 'Lead',
    interested_gold: false,
    interested_diamond: false,
    interested_silver: false,
    has_google_review: false,
    google_review_rating: 5,
    google_review_text: '',
    google_review_screenshot: '',
    has_video_review: false,
    video_review_title: '',
    video_review_url: '',
    video_review_proof: '',
    has_customer_feedback: false,
    feedback_rating: 5,
    feedback_text: '',
    customer_feedback_proof: '',
    date: new Date().toISOString().split('T')[0],
    notes: '',
    note_notification_date: '',
  });

  const handleUploadProof = async (
    key: 'google_review_screenshot' | 'video_review_proof' | 'customer_feedback_proof',
    file: File
  ) => {
    try {
      setUploadingProofKey(key);
      const fd = new FormData();
      fd.append('file', file);
      const res = await api.post('/api/v1/outdoor-marketing/customers/upload-proof', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const url = res.data?.url || res.data?.proof_url || '';
      setFormData((prev) => ({ ...prev, [key]: url }));
      success('Proof uploaded successfully.');
    } catch (err: any) {
      toastError(err?.response?.data?.detail || 'Failed to upload proof.');
    } finally {
      setUploadingProofKey(null);
    }
  };

  const fetchData = async () => {
    try {
      setIsLoading(true);
      const params: Record<string, any> = {};
      if (selectedEmpFilter !== 'all') params.employee_id = parseInt(selectedEmpFilter);
      if (selectedStatusFilter !== 'all') params.status = selectedStatusFilter;
      if (selectedAreaFilter !== 'all') params.area = selectedAreaFilter;
      if (dateFilter && dateFilter !== 'all' && dateFilter !== 'custom') {
        params.date_filter = dateFilter;
      }
      if (fromDate) params.from_date = fromDate;
      if (toDate) params.to_date = toDate;
      if (searchTerm.trim()) params.search = searchTerm.trim();

      const [custRes, empRes] = await Promise.all([
        api.get<OutdoorMarketingCustomer[]>(isAdmin ? '/api/v1/admin/outdoor-marketing/customers' : '/api/v1/outdoor-marketing/customers', { params }),
        api.get<Employee[]>(isAdmin ? '/api/v1/admin/employees' : '/api/v1/outdoor-marketing/employees'),
      ]);

      setCustomers(custRes.data || []);
      setEmployees(empRes.data || []);
      if (!formData.marketing_employee_id && empRes.data.length > 0) {
        setFormData((prev) => ({ ...prev, marketing_employee_id: empRes.data[0].id.toString() }));
      }
    } catch (err) {
      console.error('Failed to load outdoor customer leads:', err);
      toastError('Failed to fetch outdoor customer leads.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [selectedEmpFilter, selectedStatusFilter, selectedAreaFilter, dateFilter, fromDate, toDate]);

  // Unique campaign areas list for filter dropdown
  const uniqueAreas = useMemo(() => {
    const set = new Set<string>();
    customers.forEach((c) => {
      if (c.area_name && c.area_name.trim()) set.add(c.area_name.trim());
    });
    return Array.from(set).sort();
  }, [customers]);

  // Client-side instant filtering (for fast search, date periods & reviews)
  const filteredCustomers = useMemo(() => {
    return customers.filter((c) => {
      // 1. Review filter
      if (reviewFilter === 'reviewed' && !c.has_google_review && !c.has_customer_feedback) return false;
      if (reviewFilter === '5stars' && (!c.has_google_review || c.google_review_rating !== 5)) return false;

      // 2. Date Period Filter (Preset and Custom)
      if (dateFilter !== 'all') {
        const rowDate = c.date ? c.date.slice(0, 10) : '';
        const now = new Date();
        const pad = (n: number) => String(n).padStart(2, '0');
        const toLocalDateStr = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
        const todayStr = toLocalDateStr(now);

        if (dateFilter === 'today') {
          if (rowDate !== todayStr) return false;
        } else if (dateFilter === 'yesterday') {
          const yest = new Date(now);
          yest.setDate(yest.getDate() - 1);
          if (rowDate !== toLocalDateStr(yest)) return false;
        } else if (dateFilter === 'this_week') {
          const weekAgo = new Date(now);
          weekAgo.setDate(weekAgo.getDate() - 7);
          const weekAgoStr = toLocalDateStr(weekAgo);
          if (rowDate < weekAgoStr || rowDate > todayStr) return false;
        } else if (dateFilter === 'this_month') {
          const monthStart = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-01`;
          if (rowDate < monthStart || rowDate > todayStr) return false;
        } else if (dateFilter === 'custom') {
          if (fromDate && rowDate < fromDate) return false;
          if (toDate && rowDate > toDate) return false;
        }
      }

      if (fromDate && c.date && c.date.slice(0, 10) < fromDate) return false;
      if (toDate && c.date && c.date.slice(0, 10) > toDate) return false;

      // 3. Text search
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const matchesName = c.customer_name?.toLowerCase().includes(q);
        const matchesPhone = c.phone?.toLowerCase().includes(q);
        const matchesArea = c.area_name?.toLowerCase().includes(q);
                const matchesNotes = c.notes?.toLowerCase().includes(q);
        const matchesEmp = c.marketing_employee_name?.toLowerCase().includes(q) || (c.marketing_employee_code && c.marketing_employee_code.toLowerCase().includes(q));
        if (!matchesName && !matchesPhone && !matchesArea && !matchesNotes && !matchesEmp) {
          return false;
        }
      }

      return true;
    });
  }, [customers, reviewFilter, searchTerm, dateFilter, fromDate, toDate]);

  // Analytics Metrics calculated from filtered customer leads
  const stats = useMemo(() => {
    const totalLeads = filteredCustomers.length;
    const convertedCount = filteredCustomers.filter((c) => c.is_converted || c.status.toLowerCase().includes('converted') || c.status.toLowerCase().includes('closed')).length;
    const conversionRate = totalLeads > 0 ? Math.round((convertedCount / totalLeads) * 100) : 0;
        const googleReviewsCount = filteredCustomers.filter((c) => c.has_google_review).length;

    return {
      totalLeads,
      convertedCount,
      conversionRate,
      googleReviewsCount,
    };
  }, [filteredCustomers]);

  // Open Add Modal
  const openAddModal = () => {
    setEditingCustomer(null);
    setFormData({
      customer_name: '',
      phone: '',
      dob: '',
      anniversary_date: '',
      marketing_employee_id: employees[0]?.id?.toString() || '',
      area_name: '',
      status: 'Lead',
      interested_gold: false,
      interested_diamond: false,
      interested_silver: false,
      has_google_review: false,
      google_review_rating: 5,
      google_review_text: '',
      google_review_screenshot: '',
      has_video_review: false,
      video_review_title: '',
      video_review_url: '',
      video_review_proof: '',
      has_customer_feedback: false,
      feedback_rating: 5,
      feedback_text: '',
      customer_feedback_proof: '',
      date: new Date().toISOString().split('T')[0],
      notes: '',
      note_notification_date: '',
    });
    setShowAddModal(true);
  };

  // Open Edit Modal
  const openEditModal = (c: OutdoorMarketingCustomer) => {
    setEditingCustomer(c);
    const intStr = (c.interested_in || '').toLowerCase();
    setFormData({
      customer_name: c.customer_name,
      phone: c.phone || '',
      dob: c.dob || '',
      anniversary_date: c.anniversary_date || '',
      marketing_employee_id: c.marketing_employee_id?.toString() || employees[0]?.id?.toString() || '',
      area_name: c.area_name || '',
      status: c.status || 'Lead',
      interested_gold: intStr.includes('gold'),
      interested_diamond: intStr.includes('diamond'),
      interested_silver: intStr.includes('silver'),
      has_google_review: Boolean(c.has_google_review),
      google_review_rating: c.google_review_rating || 5,
      google_review_text: c.google_review_text || '',
      google_review_screenshot: c.google_review_screenshot || '',
      has_video_review: Boolean(c.has_video_review),
      video_review_title: c.video_review_title || '',
      video_review_url: c.video_review_url || '',
      video_review_proof: c.video_review_proof || '',
      has_customer_feedback: Boolean(c.has_customer_feedback),
      feedback_rating: c.feedback_rating || 5,
      feedback_text: c.feedback_text || '',
      customer_feedback_proof: c.customer_feedback_proof || '',
      date: c.date || new Date().toISOString().split('T')[0],
      notes: c.notes || '',
      note_notification_date: c.note_notification_date || '',
    });
    setShowAddModal(true);
  };

  // Save Lead Form
  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.customer_name.trim()) {
      toastError('Please enter the customer name.');
      return;
    }
    if (!formData.marketing_employee_id) {
      toastError('Please select the assisting outdoor marketer.');
      return;
    }

    const interestedArr: string[] = [];
    if (formData.interested_gold) interestedArr.push('Gold');
    if (formData.interested_diamond) interestedArr.push('Diamond');
    if (formData.interested_silver) interestedArr.push('Silver');

    const payload = {
      marketing_employee_id: parseInt(formData.marketing_employee_id),
      customer_name: formData.customer_name.trim(),
      phone: formData.phone.trim() || undefined,
      dob: formData.dob || undefined,
      anniversary_date: formData.anniversary_date || undefined,
      area_name: formData.area_name.trim() || undefined,
      status: formData.status,
      interested_in: interestedArr.join(', ') || undefined,
      has_google_review: formData.has_google_review,
      google_review_rating: formData.has_google_review ? formData.google_review_rating : undefined,
      google_review_text: formData.has_google_review && formData.google_review_text.trim() ? formData.google_review_text.trim() : undefined,
      google_review_screenshot: formData.has_google_review && formData.google_review_screenshot ? formData.google_review_screenshot : undefined,
      has_video_review: formData.has_video_review,
      video_review_title: formData.has_video_review && formData.video_review_title.trim() ? formData.video_review_title.trim() : undefined,
      video_review_url: formData.has_video_review && formData.video_review_url.trim() ? formData.video_review_url.trim() : undefined,
      video_review_proof: formData.has_video_review && formData.video_review_proof ? formData.video_review_proof : undefined,
      has_customer_feedback: formData.has_customer_feedback,
      feedback_rating: formData.has_customer_feedback ? formData.feedback_rating : undefined,
      feedback_text: formData.has_customer_feedback && formData.feedback_text.trim() ? formData.feedback_text.trim() : undefined,
      customer_feedback_proof: formData.has_customer_feedback && formData.customer_feedback_proof ? formData.customer_feedback_proof : undefined,
      date: formData.date,
      notes: formData.notes.trim() || undefined,
      note_notification_date: formData.note_notification_date || undefined,
    };

    setIsSubmitting(true);
    try {
      if (editingCustomer) {
        await api.put(`/api/v1/outdoor-marketing/customers/${editingCustomer.id}`, payload);
        success('Outdoor customer lead updated successfully.');
      } else {
        await api.post('/api/v1/outdoor-marketing/customers', payload);
        success('New outdoor customer lead created successfully.');
      }
      setShowAddModal(false);
      setEditingCustomer(null);
      fetchData();
    } catch (err: any) {
      toastError(err.response?.data?.detail || 'Failed to save customer lead.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Delete Lead
  const handleDeleteCustomer = async () => {
    if (!deleteTarget) return;
    try {
      setIsDeleting(true);
      await api.delete(`/api/v1/outdoor-marketing/customers/${deleteTarget.id}`);
      success('Customer lead record deleted.');
      setDeleteTarget(null);
      fetchData();
    } catch (err: any) {
      toastError(err.response?.data?.detail || 'Failed to delete customer lead.');
    } finally {
      setIsDeleting(false);
    }
  };

  // Export CSV
  const handleExportCSV = () => {
    if (filteredCustomers.length === 0) {
      toastError('No outdoor customer records to export.');
      return;
    }

    const headers = [
      'Customer Name',
      'Phone Number',
      'Date of Birth (DOB)',
      'Wedding Anniversary',
      'Campaign Area',
      'Assisting Field Marketer',
      'Marketer Staff Code',
      'Interested In',
      'Lead Status',
      'Google Review Given?',
      'Google Rating (Stars)',
      'Google Review Feedback',
      'Customer Feedback Given?',
      'Customer Rating (Stars)',
      'Customer Feedback Notes',
      'Field Date',
      'Notes & Inquiries',
    ];

    const csvRows: string[][] = [headers];

    filteredCustomers.forEach((c) => {
      csvRows.push([
        `"${c.customer_name.replace(/"/g, '""')}"`,
        `"${(c.phone || '').replace(/"/g, '""')}"`,
        c.dob || '',
        c.anniversary_date || '',
        `"${(c.area_name || '').replace(/"/g, '""')}"`,
        `"${(c.marketing_employee_name || 'Staff').replace(/"/g, '""')}"`,
        c.marketing_employee_code || '',
        `"${(c.interested_in || '').replace(/"/g, '""')}"`,
        `"${c.status}"`,
        c.has_google_review ? 'Yes' : 'No',
        c.has_google_review && c.google_review_rating ? c.google_review_rating.toString() : '',
        c.has_google_review ? `"${(c.google_review_text || '').replace(/"/g, '""')}"` : '',
        c.has_customer_feedback ? 'Yes' : 'No',
        c.has_customer_feedback && c.feedback_rating ? c.feedback_rating.toString() : '',
        c.has_customer_feedback ? `"${(c.feedback_text || '').replace(/"/g, '""')}"` : '',
        c.date || '',
        `"${(c.notes || '').replace(/"/g, '""')}"`,
      ]);
    });

    const csvContent = csvRows.map((e) => e.join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `Outdoor_Customer_Leads_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    success(`Exported ${filteredCustomers.length} outdoor customer leads to CSV!`);
  };

  const handleResetFilters = () => {
    setSearchTerm('');
    setSelectedEmpFilter('all');
    setSelectedAreaFilter('all');
    setSelectedStatusFilter('all');
    setReviewFilter('all');
    setDateFilter('all');
    setFromDate('');
    setToDate('');
  };

  const handleSendWhatsApp = async (customer: OutdoorMarketingCustomer) => {
    if (!customer.phone || customer.phone.replace(/\D/g, '').length < 10) {
      toastError('Customer does not have a valid 10-digit phone number.');
      return;
    }
    try {
      const res = await api.post(`/api/v1/outdoor-marketing/customers/${customer.id}/send-whatsapp`);
      if (res.data?.success) {
        success(`WhatsApp outreach sent successfully to ${customer.customer_name}!`);
      } else {
        toastError(res.data?.result?.error || 'WhatsApp message simulated/queued. Template ID can be customized in .env.');
      }
    } catch (err: any) {
      toastError(err.response?.data?.detail || 'Failed to dispatch WhatsApp message.');
    }
  };

  return (
    <div className="space-y-6 pb-16">
      {/* 1. Header Banner */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#E8E6E1] pb-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-[#065F46] bg-[#D1FAE5] px-2.5 py-0.5 rounded-full border border-[#A7F3D0]">
              Field Prospecting & Leads Ledger
            </span>
            <span className="text-xs font-semibold text-[#8A8479]">
              {selectedBranch?.name || 'Showroom'} Outdoor Teams
            </span>
          </div>
          <h1 className="text-2xl font-extrabold text-[#1D1D1B] tracking-tight mt-1 flex items-center gap-2">
            <Compass className="w-6 h-6 text-[#10B981]" />
            <span>Outdoor Marketers Customer Directory</span>
          </h1>
          <p className="text-xs text-[#8A8479] font-medium mt-0.5">
            Full ledger of customer leads gathered in the field, targeted locations, jewellery scheme promotions, and assisting staff details in each row.
          </p>
        </div>

        {/* Action Buttons (Stacked & Full-Width on Mobile, Inline on Desktop) */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 sm:gap-2.5 w-full sm:w-auto shrink-0">
          <Button
            variant="primary"
            size="md"
            onClick={openAddModal}
            leftIcon={<Plus className="w-4 h-4 text-white shrink-0" />}
            className="w-full sm:w-auto justify-center cursor-pointer shadow-xs bg-[#065F46] hover:bg-[#047857] text-white font-extrabold text-xs py-2.5 order-1 sm:order-2"
          >
            + Add Customer Lead
          </Button>

          <Button
            variant="outline"
            size="md"
            onClick={handleExportCSV}
            leftIcon={<Download className="w-4 h-4 text-[#10B981] shrink-0" />}
            className="w-full sm:w-auto justify-center cursor-pointer shadow-2xs border-[#E4DFD4] text-[#1D1D1B] hover:bg-[#FAF8F3] font-bold text-xs py-2.5 order-2 sm:order-1"
          >
            Export Leads CSV ({filteredCustomers.length})
          </Button>
        </div>
      </div>

      {/* 2. Top 4 Analytics KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white border border-[#E8E6E1] shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[10px] font-bold text-[#8A8479] uppercase tracking-wider block">
              Total Field Leads
            </span>
            <div className="text-2xl font-black text-[#1D1D1B] mt-1">{stats.totalLeads}</div>
            <span className="text-[11px] font-semibold text-[#065F46]">Acquired from Field Campaigns</span>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-[#D1FAE5] border border-[#A7F3D0] flex items-center justify-center text-[#065F46]">
            <Compass className="w-6 h-6" />
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-[#E8E6E1] shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[10px] font-bold text-[#8A8479] uppercase tracking-wider block">
              Converted Customers
            </span>
            <div className="text-2xl font-black text-[#21845F] mt-1">{stats.convertedCount}</div>
            <span className="text-[11px] font-semibold text-[#21845F]">
              {stats.conversionRate}% Conversion Rate
            </span>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-[#E8F4EE] border border-[#C5E3D5] flex items-center justify-center text-[#21845F]">
            <CheckCircle2 className="w-6 h-6" />
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-[#E8E6E1] shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[10px] font-bold text-[#8A8479] uppercase tracking-wider block">
              Active Prospects
            </span>
            <div className="text-2xl font-black text-[#7E22CE] mt-1">{stats.totalLeads - stats.convertedCount}</div>
            <span className="text-[11px] font-semibold text-[#7E22CE]">
              Field Leads in Progress
            </span>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-[#F3E8FF] border border-[#D8B4FE] flex items-center justify-center text-[#7E22CE]">
            <Compass className="w-6 h-6" />
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-[#E8E6E1] shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[10px] font-bold text-[#8A8479] uppercase tracking-wider block">
              Google 5-Star Reviews
            </span>
            <div className="text-2xl font-black text-[#D97706] mt-1">{stats.googleReviewsCount}</div>
            <span className="text-[11px] font-semibold text-[#D97706]">Field Customer Feedback</span>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-[#FEF3C7] border border-[#FDE68A] flex items-center justify-center text-[#D97706]">
            <Star className="w-6 h-6 fill-current" />
          </div>
        </div>
      </div>

      {/* 3. Filter Toolbar */}
      <div className="p-4 bg-white border border-[#E4DFD4] rounded-2xl shadow-xs space-y-3">
        <div className="flex flex-col lg:flex-row items-center gap-3">
          {/* Live Search */}
          <div className="relative flex-1 w-full">
            <Search className="w-4 h-4 text-[#8A8479] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by customer name, phone, area, notes, or staff..."
              className="w-full pl-10 pr-4 py-2 bg-[#FAF8F3] border border-[#E4DFD4] rounded-xl text-xs text-[#1D1D1B] placeholder-[#8A8479] focus:outline-none focus:border-[#10B981]"
            />
          </div>

          {/* Dropdown Filters (Structured Grid on Mobile, Flex on Desktop) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 w-full lg:w-auto">
            <select
              value={selectedEmpFilter}
              onChange={(e) => setSelectedEmpFilter(e.target.value)}
              className="w-full lg:w-48 px-3 py-2 bg-[#FAF8F3] border border-[#E4DFD4] rounded-xl text-xs font-bold text-[#1D1D1B] focus:outline-none cursor-pointer"
            >
              <option value="all">All Marketers ({employees.length})</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id.toString()}>
                  {emp.full_name} {emp.employee_code ? `(#${emp.employee_code})` : ''}
                </option>
              ))}
            </select>

            <select
              value={selectedAreaFilter}
              onChange={(e) => setSelectedAreaFilter(e.target.value)}
              className="w-full lg:w-44 px-3 py-2 bg-[#FAF8F3] border border-[#E4DFD4] rounded-xl text-xs font-bold text-[#1D1D1B] focus:outline-none cursor-pointer"
            >
              <option value="all">All Campaign Areas</option>
              {uniqueAreas.map((area) => (
                <option key={area} value={area}>
                  {area}
                </option>
              ))}
            </select>

            <select
              value={selectedStatusFilter}
              onChange={(e) => setSelectedStatusFilter(e.target.value)}
              className="w-full lg:w-36 px-3 py-2 bg-[#FAF8F3] border border-[#E4DFD4] rounded-xl text-xs font-bold text-[#1D1D1B] focus:outline-none cursor-pointer"
            >
              <option value="all">All Lead Statuses</option>
              <option value="Lead">New Lead</option>
              <option value="Interested">Interested</option>
              <option value="Converted">Converted</option>
              <option value="Contacted">Contacted</option>
              <option value="Closed">Closed</option>
              <option value="Lost">Lost</option>
            </select>
          </div>
        </div>

        {/* Date Filter & Clear row */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pt-2.5 border-t border-[#F2EEE9]">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar w-full sm:w-auto py-1 shrink-0">
            <span className="text-[11px] font-bold text-[#8A8479] shrink-0">Period:</span>
            {['all', 'today', 'yesterday', 'this_week', 'this_month'].map((df) => (
              <button
                key={df}
                onClick={() => {
                  setDateFilter(df);
                  setFromDate('');
                  setToDate('');
                }}
                className={`px-2.5 py-1 text-[11px] font-bold rounded-lg border transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                  dateFilter === df && !fromDate
                    ? 'bg-[#065F46] border-[#065F46] text-white shadow-2xs'
                    : 'bg-[#FAF8F3] border-[#E4DFD4] text-[#5E5A52] hover:bg-white'
                }`}
              >
                {df === 'all'
                  ? 'All Time'
                  : df === 'today'
                  ? 'Today'
                  : df === 'yesterday'
                  ? 'Yesterday'
                  : df === 'this_week'
                  ? 'This Week'
                  : 'This Month'}
              </button>
            ))}

            {/* Custom Range */}
            <div className="flex items-center gap-1 shrink-0 ml-1">
              <input
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setDateFilter('custom');
                }}
                className="px-2 py-1 text-xs bg-[#FAF8F3] border border-[#E4DFD4] rounded-lg font-medium text-[#1D1D1B]"
                placeholder="From"
              />
              <span className="text-xs text-[#8A8479]">to</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setDateFilter('custom');
                }}
                className="px-2 py-1 text-xs bg-[#FAF8F3] border border-[#E4DFD4] rounded-lg font-medium text-[#1D1D1B]"
                placeholder="To"
              />
            </div>
          </div>

          <div className="flex items-center justify-between w-full sm:w-auto gap-2">
            <span className="text-xs text-[#8A8479] font-medium">
              Showing <b className="text-[#1D1D1B]">{filteredCustomers.length}</b> leads
            </span>
            {(searchTerm || selectedEmpFilter !== 'all' || selectedAreaFilter !== 'all' || selectedStatusFilter !== 'all' || reviewFilter !== 'all' || dateFilter !== 'all' || fromDate) && (
              <button
                onClick={handleResetFilters}
                className="text-xs font-bold text-[#C24141] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 4. Customer Rows (Desktop Table + Mobile Responsive Cards) */}
      <div className="bg-white border border-[#E4DFD4] rounded-3xl shadow-[0_4px_18px_rgba(40,35,25,0.045)] overflow-hidden">
        {isLoading ? (
          <div className="p-12">
            <LoadingSpinner message="Loading outdoor marketer customer leads..." />
          </div>
        ) : filteredCustomers.length === 0 ? (
          <div className="p-12">
            <EmptyState
              title="No outdoor customer leads found"
              description="No field leads matched your selected filters or search terms."
              actionText="+ Add New Field Lead"
              onAction={openAddModal}
            />
          </div>
        ) : (
          <>
            {/* Mobile Card List View (< md) */}
            <div className="md:hidden divide-y divide-[#EBE6DC]">
              {filteredCustomers.map((c, idx) => (
                <div key={c.id} className="p-4 space-y-3 hover:bg-[#FAF9F6] transition-colors">
                  {/* Top: #, Customer Name, Status Badge */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-6 h-6 rounded-full bg-[#D1FAE5] text-[#065F46] font-bold text-xs flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <h4 className="font-extrabold text-sm text-[#1D1D1B] truncate">
                        {c.customer_name}
                      </h4>
                    </div>

                    <span
                      className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border shrink-0 ${
                        c.is_converted || (c.status || '').toLowerCase().includes('converted')
                          ? 'bg-[#E8F4EE] border-[#C5E3D5] text-[#21845F]'
                          : (c.status || '').toLowerCase().includes('interested')
                          ? 'bg-[#E0F2FE] border-[#BAE6FD] text-[#0284C7]'
                          : 'bg-[#FEF3C7] border-[#FDE68A] text-[#92400E]'
                      }`}
                    >
                      {c.is_converted ? '✨ Converted' : c.status}
                    </span>
                  </div>

                  {/* Phone with Direct Actions */}
                  {c.phone ? (
                    <div className="flex items-center gap-2 flex-wrap text-xs">
                      <a
                        href={`tel:${c.phone}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FAF8F3] border border-[#E4DFD4] text-[#065F46] font-bold"
                      >
                        <Phone className="w-3.5 h-3.5 text-[#10B981]" />
                        <span>{c.phone}</span>
                      </a>
                      <a
                        href={`https://wa.me/91${c.phone.replace(/[^0-9]/g, '')}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#DCFCE7] border border-[#86EFAC] text-[#166534] font-bold"
                      >
                        <span>💬 WhatsApp</span>
                      </a>
                    </div>
                  ) : (
                    <span className="text-[11px] text-[#A1A1AA] italic">No phone provided</span>
                  )}

                  {/* Birthday & Anniversary */}
                  {(c.dob || c.anniversary_date) && (
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {c.dob && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FAF1EC] border border-[#ECCFC0] text-[#B97855] text-[10px] font-bold">
                          <Cake className="w-3 h-3" />
                          <span>DOB: {c.dob}</span>
                        </span>
                      )}
                      {c.anniversary_date && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FCE7F3] border border-[#FBCFE8] text-[#BE185D] text-[10px] font-bold">
                          <Heart className="w-3 h-3 fill-current" />
                          <span>Anniv: {c.anniversary_date}</span>
                        </span>
                      )}
                    </div>
                  )}

                  {/* Marketer & Area */}
                  <div className="grid grid-cols-2 gap-2 text-xs bg-[#FAF8F5] p-2.5 rounded-xl border border-[#E8E6E1]">
                    <div>
                      <span className="text-[10px] text-[#8A8479] font-bold block uppercase">Marketer</span>
                      <span className="font-bold text-[#1D1D1B] truncate block">
                        {c.marketing_employee_name || 'Outdoor Staff'}
                      </span>
                      <span className="text-[10px] text-[#8A8479]">Date: {c.date}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-[#8A8479] font-bold block uppercase">Location</span>
                      <span className="font-bold text-[#1D1D1B] truncate block">
                        {c.area_name || 'Showroom Vicinity'}
                      </span>
                    </div>
                  </div>

                  {/* Interested In */}
                  {c.interested_in && (
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {c.interested_in.toLowerCase().includes('gold') && (
                        <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold">
                          🟡 Gold
                        </span>
                      )}
                      {c.interested_in.toLowerCase().includes('diamond') && (
                        <span className="px-2 py-0.5 rounded-md bg-cyan-50 border border-cyan-200 text-cyan-800 text-[10px] font-bold">
                          💎 Diamond
                        </span>
                      )}
                      {c.interested_in.toLowerCase().includes('silver') && (
                        <span className="px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200 text-slate-700 text-[10px] font-bold">
                          ⚪ Silver
                        </span>
                      )}
                    </div>
                  )}

                  {/* Field Photo Proof */}
                  {c.photo_url && (
                    <div className="flex items-center gap-2 bg-[#F0FDF4] border border-[#BBF7D0] rounded-xl p-2">
                      <img
                        src={getMediaUrl(c.photo_url)}
                        alt="Field Photo"
                        className="w-11 h-11 object-cover rounded-lg border border-[#86EFAC] shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <span className="text-[11px] font-bold text-[#166534] block truncate">Field Interaction Photo</span>
                        <button
                          type="button"
                          onClick={() => setPreviewProofUrl(c.photo_url!)}
                          className="inline-flex items-center gap-1 text-[10px] text-[#21845F] font-bold hover:underline cursor-pointer mt-0.5"
                        >
                          <Eye className="w-3 h-3" />
                          <span>View Full Photo</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Review Proofs / Feedback Badges */}
                  {(c.has_google_review || c.has_video_review || c.has_customer_feedback) && (
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {c.has_google_review && (
                        <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FEF3C7] border border-[#FDE68A] text-[#92400E] text-[10px] font-bold">
                          <Star className="w-3 h-3 fill-current text-amber-500" />
                          <span>{c.google_review_rating || 5}★ Review</span>
                          {c.google_review_screenshot && (
                            <button
                              type="button"
                              onClick={() => setPreviewProofUrl(c.google_review_screenshot!)}
                              className="ml-1 text-[#92400E] underline font-bold"
                            >
                              Proof
                            </button>
                          )}
                        </div>
                      )}
                      {c.has_video_review && (
                        <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] text-[#1E40AF] text-[10px] font-bold">
                          <Video className="w-3 h-3 text-[#2563EB]" />
                          <span>Video</span>
                          {c.video_review_proof && (
                            <button
                              type="button"
                              onClick={() => setPreviewProofUrl(c.video_review_proof!)}
                              className="ml-1 text-[#1E40AF] underline font-bold"
                            >
                              Proof
                            </button>
                          )}
                        </div>
                      )}
                      {c.has_customer_feedback && (
                        <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F0FDF4] border border-[#DCFCE7] text-[#065F46] text-[10px] font-bold">
                          <MessageSquareHeart className="w-3 h-3 text-[#065F46]" />
                          <span>Feedback</span>
                          {c.customer_feedback_proof && (
                            <button
                              type="button"
                              onClick={() => setPreviewProofUrl(c.customer_feedback_proof!)}
                              className="ml-1 text-[#065F46] underline font-bold"
                            >
                              Proof
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Notes & Reminder Date */}
                  {(c.notes || c.note_notification_date) && (
                    <div className="text-xs text-[#5E5A52] bg-white p-2.5 rounded-xl border border-[#EBE6DC] space-y-1">
                      {c.note_notification_date && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#EFF6FF] border border-[#BFDBFE] text-[#1E40AF] text-[10px] font-bold">
                          <Bell className="w-2.5 h-2.5 text-[#2563EB]" />
                          <span>Reminder: {c.note_notification_date}</span>
                        </span>
                      )}
                      {c.notes && <p className="line-clamp-2">{c.notes}</p>}
                    </div>
                  )}

                  {/* Actions Row */}
                  <div className="flex items-center justify-end gap-2 pt-1 border-t border-[#F0EFEA] flex-wrap">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleSendWhatsApp(c)}
                      leftIcon={<MessageSquare className="w-3.5 h-3.5 text-[#16A34A]" />}
                      className="font-bold text-xs border-emerald-300 text-emerald-800 bg-emerald-50 hover:bg-emerald-100"
                    >
                      WhatsApp
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => openEditModal(c)}
                      leftIcon={<Edit2 className="w-3.5 h-3.5 text-[#065F46]" />}
                      className="font-bold text-xs border-[#E4DFD4] text-[#1D1D1B]"
                    >
                      Edit Lead
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setDeleteTarget(c)}
                      leftIcon={<Trash2 className="w-3.5 h-3.5 text-red-600" />}
                      className="font-bold text-xs border-red-200 text-red-600 hover:bg-red-50"
                    >
                      Delete
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table View (>= md) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#FAF8F3] border-b border-[#E4DFD4] text-[#5E5A52] uppercase font-bold text-[10px] tracking-wider">
                <tr>
                  <th className="px-4 py-3.5">Customer Contact & Celebrations</th>
                  <th className="px-4 py-3.5">Assisting Field Marketer</th>
                  <th className="px-4 py-3.5">Campaign Location / Status</th>
                  <th className="px-4 py-3.5">Jewellery Interest & Target</th>
                  <th className="px-4 py-3.5">Google 5-Star Review</th>
                  <th className="px-4 py-3.5">Field Inquiries & Notes</th>
                  <th className="px-4 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EBE6DC] font-medium text-[#1D1D1B]">
                {filteredCustomers.map((c, idx) => (
                  <tr key={c.id} className="hover:bg-[#FAF9F6] transition-colors group">
                    {/* 1. Customer Details */}
                    <td className="px-4 py-3.5 align-top">
                      <div className="font-extrabold text-[#1D1D1B] text-sm flex items-center gap-1.5">
                        <span className="w-6 h-6 rounded-full bg-[#D1FAE5] text-[#065F46] font-bold text-xs flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <span>{c.customer_name}</span>
                      </div>

                      {/* Phone */}
                      {c.phone ? (
                        <div className="flex items-center gap-1.5 mt-1 text-xs text-[#065F46] font-semibold">
                          <Phone className="w-3 h-3 text-[#10B981]" />
                          <span>{c.phone}</span>
                          <a
                            href={`https://wa.me/91${c.phone.replace(/[^0-9]/g, '')}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Chat on WhatsApp"
                            className="text-[#25D366] hover:opacity-80 p-0.5 rounded"
                          >
                            💬
                          </a>
                        </div>
                      ) : (
                        <span className="text-[10px] text-[#A1A1AA] italic">No phone provided</span>
                      )}

                      {/* Birthday & Anniversary */}
                      {(c.dob || c.anniversary_date) && (
                        <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
                          {c.dob && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[#FAF1EC] border border-[#ECCFC0] text-[#B97855] text-[10px] font-bold">
                              <Cake className="w-2.5 h-2.5" />
                              <span>DOB: {c.dob}</span>
                            </span>
                          )}
                          {c.anniversary_date && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[#FCE7F3] border border-[#FBCFE8] text-[#BE185D] text-[10px] font-bold">
                              <Heart className="w-2.5 h-2.5 fill-current" />
                              <span>Anniv: {c.anniversary_date}</span>
                            </span>
                          )}
                        </div>
                      )}

                      {/* Field Interaction Photo */}
                      {c.photo_url && (
                        <div className="flex items-center gap-1.5 mt-2 bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg p-1 w-fit">
                          <img
                            src={getMediaUrl(c.photo_url)}
                            alt="Lead Photo"
                            className="w-7 h-7 rounded object-cover border border-[#86EFAC] shrink-0"
                          />
                          <button
                            type="button"
                            onClick={() => setPreviewProofUrl(c.photo_url!)}
                            className="text-[10px] text-[#21845F] font-bold hover:underline cursor-pointer pr-1 flex items-center gap-0.5"
                          >
                            <Eye className="w-3 h-3" />
                            <span>Photo</span>
                          </button>
                        </div>
                      )}
                    </td>

                    {/* 2. Assisting Outdoor Marketer */}
                    <td className="px-4 py-3.5 align-top">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-xl bg-[#FAF8F3] border border-[#E4DFD4] text-[#065F46] font-bold text-xs flex items-center justify-center shrink-0">
                          {(c.marketing_employee_name || 'M').charAt(0)}
                        </div>
                        <div>
                          <span className="font-bold text-[#1D1D1B] block">
                            {c.marketing_employee_name || 'Outdoor Staff'}
                          </span>
                          <div className="flex items-center gap-1 text-[10px] text-[#8A8479]">
                            {c.marketing_employee_code && (
                              <span className="font-mono font-bold bg-[#F2EEE9] px-1 rounded text-[#5E5A52]">
                                #{c.marketing_employee_code}
                              </span>
                            )}
                            {c.marketing_employee_designation && (
                              <span>• {c.marketing_employee_designation}</span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="text-[10px] text-[#8A8479] mt-1.5 flex items-center gap-1 font-mono">
                        <Clock className="w-3 h-3 text-[#A1A1AA]" />
                        <span>Date: {c.date}</span>
                      </div>
                    </td>

                    {/* 3. Campaign Area & Lead Status */}
                    <td className="px-4 py-3.5 align-top">
                      {c.area_name ? (
                        <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FAF8F3] border border-[#E4DFD4] text-[#1D1D1B] font-bold text-xs">
                          <MapPin className="w-3 h-3 text-[#9A782F]" />
                          <span>{c.area_name}</span>
                        </div>
                      ) : (
                        <span className="text-[11px] text-[#A1A1AA] italic">Showroom Vicinity</span>
                      )}

                      <div className="mt-1.5">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            c.is_converted || c.status.toLowerCase().includes('converted')
                              ? 'bg-[#E8F4EE] border-[#C5E3D5] text-[#21845F]'
                              : c.status.toLowerCase().includes('interested')
                              ? 'bg-[#E0F2FE] border-[#BAE6FD] text-[#0284C7]'
                              : 'bg-[#FEF3C7] border-[#FDE68A] text-[#92400E]'
                          }`}
                        >
                          {c.is_converted ? '✨ Converted' : c.status}
                        </span>
                      </div>
                    </td>

                    {/* 4. Jewelry Interest */}
                    <td className="px-4 py-3.5 align-top">
                      {c.interested_in ? (
                        <div className="flex items-center gap-1 flex-wrap">
                          {c.interested_in.toLowerCase().includes('gold') && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold">
                              🟡 Gold
                            </span>
                          )}
                          {c.interested_in.toLowerCase().includes('diamond') && (
                            <span className="px-1.5 py-0.5 rounded bg-cyan-50 border border-cyan-200 text-cyan-800 text-[10px] font-bold">
                              💎 Diamond
                            </span>
                          )}
                          {c.interested_in.toLowerCase().includes('silver') && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-50 border border-slate-200 text-slate-700 text-[10px] font-bold">
                              ⚪ Silver
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-[10px] text-[#A1A1AA] italic block">—</span>
                      )}
                    </td>

                    {/* 5. Google Review, Video Review & Customer Feedback */}
                    <td className="px-4 py-3.5 align-top max-w-[220px]">
                      <div className="space-y-1.5">
                        {c.has_google_review && (
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-1.5 text-[#D97706] font-bold text-[11px]">
                              <Star className="w-3.5 h-3.5 fill-current" />
                              <span>{c.google_review_rating || 5} Stars Google</span>
                              {c.google_review_screenshot && (
                                <button
                                  type="button"
                                  onClick={() => setPreviewProofUrl(c.google_review_screenshot!)}
                                  className="p-0.5 text-[#92400E] hover:bg-[#FEF3C7] rounded cursor-pointer"
                                  title="View Google Review Proof"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                            {c.google_review_text && (
                              <p className="text-[11px] text-[#5E5A52] italic truncate" title={c.google_review_text}>
                                "{c.google_review_text}"
                              </p>
                            )}
                          </div>
                        )}

                        {c.has_video_review && (
                          <div className="space-y-0.5 pt-0.5">
                            <div className="flex items-center gap-1.5 text-[#2563EB] font-bold text-[11px]">
                              <Video className="w-3.5 h-3.5" />
                              <span>Video Review</span>
                              {c.video_review_proof && (
                                <button
                                  type="button"
                                  onClick={() => setPreviewProofUrl(c.video_review_proof!)}
                                  className="p-0.5 text-[#1E40AF] hover:bg-[#EFF6FF] rounded cursor-pointer"
                                  title="View Video Review Proof"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {c.video_review_url && (
                                <a
                                  href={c.video_review_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-[10px] text-[#2563EB] underline ml-1"
                                  title="Open Video URL"
                                >
                                  Link
                                </a>
                              )}
                            </div>
                            {c.video_review_title && (
                              <p className="text-[10px] text-[#1E40AF] truncate" title={c.video_review_title}>
                                {c.video_review_title}
                              </p>
                            )}
                          </div>
                        )}

                        {c.has_customer_feedback && (
                          <div className="space-y-0.5 pt-0.5">
                            <div className="flex items-center gap-1.5 text-[#065F46] font-bold text-[11px]">
                              <MessageSquareHeart className="w-3.5 h-3.5 text-[#065F46]" />
                              <span>{c.feedback_rating || 5}★ Feedback</span>
                              {c.customer_feedback_proof && (
                                <button
                                  type="button"
                                  onClick={() => setPreviewProofUrl(c.customer_feedback_proof!)}
                                  className="p-0.5 text-[#065F46] hover:bg-[#E8F4EE] rounded cursor-pointer"
                                  title="View Customer Feedback Proof"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                            {c.feedback_text && (
                              <p className="text-[11px] text-[#5E5A52] italic truncate" title={c.feedback_text}>
                                "{c.feedback_text}"
                              </p>
                            )}
                          </div>
                        )}

                        {!c.has_google_review && !c.has_video_review && !c.has_customer_feedback && (
                          <span className="text-[11px] text-[#A1A1AA] italic">No review</span>
                        )}
                      </div>
                    </td>

                    {/* 6. Notes & Remarks */}
                    <td className="px-4 py-3.5 align-top max-w-[220px]">
                      <div className="space-y-1">
                        {c.note_notification_date && (
                          <div>
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[#EFF6FF] border border-[#BFDBFE] text-[#1E40AF] text-[10px] font-bold">
                              <Bell className="w-2.5 h-2.5 text-[#2563EB]" />
                              <span>Reminder: {c.note_notification_date}</span>
                            </span>
                          </div>
                        )}
                        {c.updated_by_manager && (
                          <div>
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] text-[10px] font-bold">
                              <Check className="w-2.5 h-2.5" />
                              <span>Updated by Manager</span>
                            </span>
                          </div>
                        )}
                        <p className="text-xs text-[#5E5A52] line-clamp-2" title={c.notes}>
                          {c.notes || <span className="text-[#A1A1AA] italic">—</span>}
                        </p>
                      </div>
                    </td>

                    {/* 7. Actions */}
                    <td className="px-4 py-3.5 align-top text-right shrink-0">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleSendWhatsApp(c)}
                          title="Send WhatsApp Outreach Message"
                          className="p-1.5 text-emerald-700 hover:text-emerald-900 hover:bg-emerald-100 rounded-lg transition-colors cursor-pointer"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => openEditModal(c)}
                          title="Edit Customer Lead"
                          className="p-1.5 text-[#8A8479] hover:text-[#065F46] hover:bg-[#D1FAE5] rounded-lg transition-colors cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setDeleteTarget(c)}
                          title="Delete Lead Record"
                          className="p-1.5 text-[#8A8479] hover:text-[#C24141] hover:bg-[#FEE2E2] rounded-lg transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
        )}
      </div>

      {/* Add / Edit Customer Lead Modal */}
      <Modal
        isOpen={showAddModal}
        onClose={() => {
          setShowAddModal(false);
          setEditingCustomer(null);
        }}
        title={editingCustomer ? 'Edit Outdoor Customer Lead' : 'Add Outdoor Customer Lead'}
        subtitle={`Log field prospect details acquired for ${selectedBranch?.name || 'Showroom'}`}
        footer={
          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2 w-full">
            <Button
              variant="outline"
              size="md"
              onClick={() => {
                setShowAddModal(false);
                setEditingCustomer(null);
              }}
              className="w-full sm:w-auto justify-center py-2.5 font-semibold text-xs border-[#E4DFD4] text-[#5E5A52] hover:bg-[#FAF8F5]"
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="md"
              onClick={handleSubmitForm}
              isLoading={isSubmitting}
              className="w-full sm:w-auto justify-center py-2.5 font-extrabold text-xs bg-[#065F46] hover:bg-[#047857] text-white shadow-xs"
            >
              {editingCustomer ? 'Update Lead' : 'Save Customer Lead'}
            </Button>
          </div>
        }
      >
        <form onSubmit={handleSubmitForm} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Customer Full Name *"
              value={formData.customer_name}
              onChange={(e) => setFormData({ ...formData, customer_name: e.target.value })}
              placeholder="e.g. Ramesh Kumar"
              required
              autoFocus
            />
            <Input
              label="Phone Number"
              type="tel"
              value={formData.phone}
              onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
              placeholder="e.g. 9876543210"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Date of Birth (DOB)"
              type="date"
              value={formData.dob}
              onChange={(e) => setFormData({ ...formData, dob: e.target.value })}
            />
            <Input
              label="Wedding Anniversary Date"
              type="date"
              value={formData.anniversary_date}
              onChange={(e) => setFormData({ ...formData, anniversary_date: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select
              label="Assisting Field Marketer (Staff) *"
              value={formData.marketing_employee_id}
              onChange={(e) => setFormData({ ...formData, marketing_employee_id: e.target.value })}
              options={employees.map((emp) => ({
                value: emp.id.toString(),
                label: `${emp.full_name} ${emp.employee_code ? `(#${emp.employee_code})` : ''}`,
              }))}
            />
            <Input
              label="Campaign Area / Location *"
              value={formData.area_name}
              onChange={(e) => setFormData({ ...formData, area_name: e.target.value })}
              placeholder="e.g. Yelahanka Old Town Market"
              required
            />
          </div>

          {/* Jewelry Interest Selection Cards (Responsive Grid for Mobile & Desktop) */}
          <div>
            <label className="block text-xs font-bold text-[#1D1D1B] mb-2">
              Customer Interested In
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-2.5">
              <label
                className={`flex items-center gap-2.5 p-2.5 sm:p-3 rounded-xl border cursor-pointer transition-all ${
                  formData.interested_gold
                    ? 'bg-[#FEF3C7] border-[#F59E0B] text-[#92400E] shadow-2xs font-extrabold'
                    : 'bg-[#FAF8F5] border-[#E8E6E1] text-[#5E5A52] hover:bg-[#F3EFE6] font-semibold'
                }`}
              >
                <input
                  type="checkbox"
                  checked={formData.interested_gold}
                  onChange={(e) => setFormData({ ...formData, interested_gold: e.target.checked })}
                  className="w-4 h-4 rounded text-amber-600 focus:ring-amber-500 shrink-0"
                />
                <span className="text-xs flex items-center gap-1.5">
                  <span>🟡</span>
                  <span>Gold Jewellery</span>
                </span>
              </label>

              <label
                className={`flex items-center gap-2.5 p-2.5 sm:p-3 rounded-xl border cursor-pointer transition-all ${
                  formData.interested_diamond
                    ? 'bg-[#E0F2FE] border-[#0284C7] text-[#0369A1] shadow-2xs font-extrabold'
                    : 'bg-[#FAF8F5] border-[#E8E6E1] text-[#5E5A52] hover:bg-[#F3EFE6] font-semibold'
                }`}
              >
                <input
                  type="checkbox"
                  checked={formData.interested_diamond}
                  onChange={(e) => setFormData({ ...formData, interested_diamond: e.target.checked })}
                  className="w-4 h-4 rounded text-cyan-600 focus:ring-cyan-500 shrink-0"
                />
                <span className="text-xs flex items-center gap-1.5">
                  <span>💎</span>
                  <span>Diamond Collection</span>
                </span>
              </label>

              <label
                className={`flex items-center gap-2.5 p-2.5 sm:p-3 rounded-xl border cursor-pointer transition-all ${
                  formData.interested_silver
                    ? 'bg-[#F1F5F9] border-[#64748B] text-[#334155] shadow-2xs font-extrabold'
                    : 'bg-[#FAF8F5] border-[#E8E6E1] text-[#5E5A52] hover:bg-[#F3EFE6] font-semibold'
                }`}
              >
                <input
                  type="checkbox"
                  checked={formData.interested_silver}
                  onChange={(e) => setFormData({ ...formData, interested_silver: e.target.checked })}
                  className="w-4 h-4 rounded text-slate-600 focus:ring-slate-500 shrink-0"
                />
                <span className="text-xs flex items-center gap-1.5">
                  <span>⚪</span>
                  <span>Silver Articles</span>
                </span>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select
              label="Lead Status"
              value={formData.status}
              onChange={(e) => setFormData({ ...formData, status: e.target.value })}
              options={[
                { value: 'Lead', label: 'New Lead' },
                { value: 'Interested', label: 'Interested / Visit Promised' },
                { value: 'Converted', label: 'Converted / Enrolled' },
                { value: 'Contacted', label: 'Contacted' },
                { value: 'Closed', label: 'Closed' },
                { value: 'Lost', label: 'Not Interested' },
              ]}
            />
            <Input
              label="Campaign Date"
              type="date"
              value={formData.date}
              onChange={(e) => setFormData({ ...formData, date: e.target.value })}
            />
          </div>

          {/* Side by Side: Google Review & Customer Feedback */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Google Review Checkbox */}
            <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E8E6E1] space-y-2">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={formData.has_google_review}
                  onChange={(e) => setFormData({ ...formData, has_google_review: e.target.checked })}
                  className="w-4 h-4 rounded text-[#D97706] focus:ring-[#D97706]"
                />
                <span className="text-xs font-bold text-[#1D1D1B] flex items-center gap-1">
                  <Star className="w-3.5 h-3.5 text-[#D97706] fill-current" />
                  <span>5-Star Google Review</span>
                </span>
              </label>

              {formData.has_google_review && (
                <div className="space-y-2 pt-1">
                  <div>
                    <Select
                      label="Rating"
                      value={formData.google_review_rating.toString()}
                      onChange={(e) => setFormData({ ...formData, google_review_rating: parseInt(e.target.value) || 5 })}
                      options={[
                        { value: '5', label: '⭐⭐⭐⭐⭐ 5 Stars' },
                        { value: '4', label: '⭐⭐⭐⭐ 4 Stars' },
                        { value: '3', label: '⭐⭐⭐ 3 Stars' },
                      ]}
                    />
                  </div>
                  <div>
                    <Input
                      label="Review Snippet"
                      value={formData.google_review_text}
                      onChange={(e) => setFormData({ ...formData, google_review_text: e.target.value })}
                      placeholder="e.g. Very helpful staff..."
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#5E5A52] uppercase mb-1">
                      Google Review Proof Screenshot
                    </label>
                    {formData.google_review_screenshot ? (
                      <div className="flex items-center gap-2 bg-white border border-[#FDE68A] rounded-xl p-2 shadow-2xs">
                        <img
                          src={getMediaUrl(formData.google_review_screenshot)}
                          alt="Review Proof"
                          className="w-10 h-10 object-cover rounded-lg border border-[#E6E1D6] shrink-0"
                        />
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-bold text-[#92400E] truncate">Screenshot Attached</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPreviewProofUrl(formData.google_review_screenshot)}
                          className="p-1.5 text-[#92400E] hover:bg-[#FEF3C7] rounded-lg cursor-pointer"
                          title="View"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setFormData({ ...formData, google_review_screenshot: '' })}
                          className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                          title="Remove"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <label className="flex items-center justify-center gap-1.5 w-full py-2 px-3 rounded-xl border border-dashed border-[#D97706]/40 hover:border-[#D97706] bg-white text-xs font-bold text-[#D97706] cursor-pointer transition-all">
                        {uploadingProofKey === 'google_review_screenshot' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Camera className="w-3.5 h-3.5" />
                        )}
                        <span>{uploadingProofKey === 'google_review_screenshot' ? 'Uploading...' : '+ Upload Review Screenshot'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            if (e.target.files?.[0]) handleUploadProof('google_review_screenshot', e.target.files[0]);
                          }}
                        />
                      </label>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Customer Direct Feedback Checkbox */}
            <div className="p-3 rounded-xl bg-[#F0FDF4] border border-[#DCFCE7] space-y-2">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={formData.has_customer_feedback}
                  onChange={(e) => setFormData({ ...formData, has_customer_feedback: e.target.checked })}
                  className="w-4 h-4 rounded text-[#065F46] focus:ring-[#065F46]"
                />
                <span className="text-xs font-bold text-[#1D1D1B] flex items-center gap-1">
                  <MessageSquareHeart className="w-3.5 h-3.5 text-[#065F46]" />
                  <span>Customer Direct Feedback</span>
                </span>
              </label>

              {formData.has_customer_feedback && (
                <div className="space-y-2 pt-1">
                  <div>
                    <Select
                      label="Rating"
                      value={formData.feedback_rating.toString()}
                      onChange={(e) => setFormData({ ...formData, feedback_rating: parseInt(e.target.value) || 5 })}
                      options={[
                        { value: '5', label: '⭐⭐⭐⭐⭐ 5 Stars' },
                        { value: '4', label: '⭐⭐⭐⭐ 4 Stars' },
                        { value: '3', label: '⭐⭐⭐ 3 Stars' },
                        { value: '2', label: '⭐⭐ 2 Stars' },
                        { value: '1', label: '⭐ 1 Star' },
                      ]}
                    />
                  </div>
                  <div>
                    <Input
                      label="Feedback Notes"
                      value={formData.feedback_text}
                      onChange={(e) => setFormData({ ...formData, feedback_text: e.target.value })}
                      placeholder="e.g. Explained scheme clearly..."
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#5E5A52] uppercase mb-1">
                      Feedback Video / Proof
                    </label>
                    {formData.customer_feedback_proof ? (
                      <div className="flex items-center gap-2 bg-white border border-[#DCFCE7] rounded-xl p-2 shadow-2xs">
                        <div className="w-10 h-10 rounded-lg bg-[#E8F4EE] border border-[#A7F3D0] flex items-center justify-center shrink-0 text-[#065F46] font-bold text-xs">
                          {formData.customer_feedback_proof.match(/\.(mp4|webm|mov|avi)$/i) ? '🎬' : '🖼️'}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-bold text-[#065F46] truncate">Feedback Proof Attached</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPreviewProofUrl(formData.customer_feedback_proof)}
                          className="p-1.5 text-[#065F46] hover:bg-[#E8F4EE] rounded-lg cursor-pointer"
                          title="View"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setFormData({ ...formData, customer_feedback_proof: '' })}
                          className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                          title="Remove"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <label className="flex items-center justify-center gap-1.5 w-full py-2 px-3 rounded-xl border border-dashed border-[#065F46]/40 hover:border-[#065F46] bg-white text-xs font-bold text-[#065F46] cursor-pointer transition-all">
                        {uploadingProofKey === 'customer_feedback_proof' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Camera className="w-3.5 h-3.5" />
                        )}
                        <span>{uploadingProofKey === 'customer_feedback_proof' ? 'Uploading...' : '+ Upload Feedback Proof (Photo/Video)'}</span>
                        <input
                          type="file"
                          accept="image/*,video/*"
                          className="hidden"
                          onChange={(e) => {
                            if (e.target.files?.[0]) handleUploadProof('customer_feedback_proof', e.target.files[0]);
                          }}
                        />
                      </label>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Customer Video Review Box */}
          <div className="p-3.5 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] space-y-2.5">
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={formData.has_video_review}
                onChange={(e) => setFormData({ ...formData, has_video_review: e.target.checked })}
                className="w-4 h-4 rounded text-[#2563EB] focus:ring-[#2563EB]"
              />
              <span className="text-xs font-bold text-[#1D1D1B] flex items-center gap-1">
                <Video className="w-3.5 h-3.5 text-[#2563EB]" />
                <span className="text-[#1E40AF]">Customer Video Review Recorded</span>
              </span>
            </label>

            {formData.has_video_review && (
              <div className="space-y-2.5 pt-1 border-t border-[#DBEAFE]">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input
                    label="Video Review Title / Description"
                    value={formData.video_review_title}
                    onChange={(e) => setFormData({ ...formData, video_review_title: e.target.value })}
                    placeholder="e.g. Bridal Jewellery Customer Experience"
                  />
                  <Input
                    label="Video Link / Reel URL (Optional)"
                    value={formData.video_review_url}
                    onChange={(e) => setFormData({ ...formData, video_review_url: e.target.value })}
                    placeholder="e.g. https://youtu.be/... or Instagram reel"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#5E5A52] uppercase mb-1">
                    Video Proof (Photo / Video Clip)
                  </label>
                  {formData.video_review_proof ? (
                    <div className="flex items-center gap-2 bg-white border border-[#BFDBFE] rounded-xl p-2 shadow-2xs">
                      <div className="w-10 h-10 rounded-lg bg-[#DBEAFE] border border-[#93C5FD] flex items-center justify-center shrink-0 text-[#1E40AF] font-bold text-xs">
                        {formData.video_review_proof.match(/\.(mp4|webm|mov|avi)$/i) ? '🎬' : '🖼️'}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold text-[#1E40AF] truncate">Video Proof Attached</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPreviewProofUrl(formData.video_review_proof)}
                        className="p-1.5 text-[#1E40AF] hover:bg-[#EFF6FF] rounded-lg cursor-pointer"
                        title="View"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, video_review_proof: '' })}
                        className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                        title="Remove"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <label className="flex items-center justify-center gap-1.5 w-full py-2 px-3 rounded-xl border border-dashed border-[#2563EB]/40 hover:border-[#2563EB] bg-white text-xs font-bold text-[#2563EB] cursor-pointer transition-all">
                      {uploadingProofKey === 'video_review_proof' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Video className="w-3.5 h-3.5" />
                      )}
                      <span>{uploadingProofKey === 'video_review_proof' ? 'Uploading...' : '+ Upload Video Review Proof'}</span>
                      <input
                        type="file"
                        accept="image/*,video/*"
                        className="hidden"
                        onChange={(e) => {
                          if (e.target.files?.[0]) handleUploadProof('video_review_proof', e.target.files[0]);
                        }}
                      />
                    </label>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Inquiries & Follow-up Remarks / Notes"
              value={formData.notes}
              onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
              placeholder="e.g. Promised showroom visit on Sunday for bridal set"
            />
            <div>
              <Input
                label="Note Reminder / Notification Date"
                type="date"
                value={formData.note_notification_date}
                onChange={(e) => setFormData({ ...formData, note_notification_date: e.target.value })}
              />
              <p className="text-[10px] text-[#8A8479] mt-1 flex items-center gap-1">
                <Bell className="w-3 h-3 text-[#2563EB]" />
                <span>Will trigger manager header notification on this date</span>
              </p>
            </div>
          </div>
        </form>
      </Modal>

      {/* Proof Preview Modal */}
      {previewProofUrl && (
        <Modal
          isOpen={!!previewProofUrl}
          onClose={() => setPreviewProofUrl(null)}
          title="Review & Feedback Proof"
          subtitle="Field marketing customer review verification asset"
          footer={
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPreviewProofUrl(null)}
            >
              Close
            </Button>
          }
        >
          <div className="flex items-center justify-center max-h-[70vh] overflow-hidden rounded-xl bg-black/90 p-2">
            {previewProofUrl.match(/\.(mp4|webm|mov|avi)$/i) ? (
              <video
                src={getMediaUrl(previewProofUrl)}
                controls
                autoPlay
                className="max-h-[65vh] max-w-full rounded-lg"
              />
            ) : (
              <img
                src={getMediaUrl(previewProofUrl)}
                alt="Proof Preview"
                className="max-h-[65vh] max-w-full object-contain rounded-lg"
              />
            )}
          </div>
        </Modal>
      )}

      {/* Delete Confirmation */}
      <ConfirmDialog
        isOpen={!!deleteTarget}
        title="Delete Customer Lead"
        message={`Are you sure you want to delete the outdoor customer lead for "${deleteTarget?.customer_name || 'Customer'}"? This action cannot be undone.`}
        confirmText="Delete Lead"
        variant="danger"
        isLoading={isDeleting}
        onConfirm={handleDeleteCustomer}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
};
