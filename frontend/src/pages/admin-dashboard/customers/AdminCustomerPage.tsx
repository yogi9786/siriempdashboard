import React, { useEffect, useState } from 'react';
import {
  UserCheck,
  Search,
  Filter,
  Building2,
  Phone,
  Mail,
  MapPin,
  Calendar,
  Plus,
  Download,
  Send,
  MessageSquare,
} from 'lucide-react';
import { Customer, Branch, WhatsAppCustomerRecipient } from '../../../types';
import { exportCustomerActivitiesToCSV } from '../../../utils/customerUtils';
import { SendWhatsAppModal } from '../../../components/shared/whatsapp/SendWhatsAppModal';
import { LoadingSpinner } from '../../../components/shared/ui/LoadingSpinner';
import { EmptyState } from '../../../components/shared/ui/EmptyState';
import { Modal } from '../../../components/shared/ui/Modal';
import { Input } from '../../../components/shared/ui/Input';
import { Select } from '../../../components/shared/ui/Select';
import { Button } from '../../../components/shared/ui/Button';
import { useAdminBranch } from '../../../context/AdminBranchContext';
import { useToast } from '../../../context/ToastContext';
import api from '../../../api/client';

export const AdminCustomerPage: React.FC = () => {
  const { branches, selectedBranchId, setSelectedBranchId } = useAdminBranch();
  const { success, error: toastError } = useToast();

  const [customers, setCustomers] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [branchFilter, setBranchFilter] = useState<string>(selectedBranchId?.toString() || 'all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [visitSourceFilter, setVisitSourceFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<string>('all');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');

  // Add Customer Modal
  const [showAddModal, setShowAddModal] = useState<boolean>(false);
  const [addName, setAddName] = useState<string>('');
  const [addPhone, setAddPhone] = useState<string>('');
  const [addEmail, setAddEmail] = useState<string>('');
  const [addCity, setAddCity] = useState<string>('');
  const [addAddress, setAddAddress] = useState<string>('');
  const [addBranchId, setAddBranchId] = useState<string>('1');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Bulk WhatsApp Selection
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [isWhatsAppModalOpen, setIsWhatsAppModalOpen] = useState<boolean>(false);
  const [whatsAppRecipients, setWhatsAppRecipients] = useState<WhatsAppCustomerRecipient[]>([]);

  const getCustomerPhone = (c: any) => (c.whatsapp_number || c.phone_number || c.phone || '').trim();
  const hasValidPhone = (c: any) => getCustomerPhone(c).replace(/\D/g, '').length >= 10;
  const eligibleCustomers = customers.filter(hasValidPhone);
  const isAllSelected = eligibleCustomers.length > 0 && eligibleCustomers.every((c) => selectedIds.has(c.id));
  const isSomeSelected = eligibleCustomers.some((c) => selectedIds.has(c.id)) && !isAllSelected;

  const handleToggleSelectAll = () => {
    if (isAllSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(eligibleCustomers.map((c) => c.id)));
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
    const list: WhatsAppCustomerRecipient[] = [];
    for (const c of customers) {
      if (!selectedIds.has(c.id)) continue;
      const phone = getCustomerPhone(c);
      const digits = phone.replace(/\D/g, '');
      if (digits.length < 10) continue;
      const key = digits.slice(-10);
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({
        name: c.customer_name || c.full_name || 'Customer',
        phone,
      });
    }
    if (list.length === 0) {
      toastError('Please select at least one customer with a valid 10-digit phone number.');
      return;
    }
    setWhatsAppRecipients(list);
    setIsWhatsAppModalOpen(true);
  };

  useEffect(() => {
    if (selectedBranchId !== null && selectedBranchId !== undefined) {
      setBranchFilter(selectedBranchId.toString());
    } else {
      setBranchFilter('all');
    }
  }, [selectedBranchId]);

  const fetchCustomers = async () => {
    try {
      setIsLoading(true);
      const params: Record<string, any> = {};
      if (searchTerm.trim()) params.search = searchTerm.trim();
      if (branchFilter !== 'all') params.branch_id = parseInt(branchFilter);
      if (statusFilter !== 'all') params.status = statusFilter;
      if (visitSourceFilter !== 'all') params.visit_source = visitSourceFilter;
      if (dateFilter && dateFilter !== 'all' && dateFilter !== 'custom') params.date_filter = dateFilter;
      if (fromDate) params.from_date = fromDate;
      if (toDate) params.to_date = toDate;

      const res = await api.get<any[]>('/api/v1/admin/customers', { params });
      setCustomers(res.data);
    } catch (err) {
      console.error('Failed to load customers:', err);
      toastError('Failed to fetch customer directory.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchCustomers();
  }, [searchTerm, branchFilter, statusFilter, visitSourceFilter, dateFilter, fromDate, toDate]);

  const handleAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIsSubmitting(true);
      await api.post('/api/v1/admin/customers', {
        branch_id: parseInt(addBranchId),
        full_name: addName.trim(),
        phone: addPhone.trim(),
        email: addEmail.trim() || undefined,
        city: addCity.trim() || undefined,
        address: addAddress.trim() || undefined,
      });
      success(`Customer ${addName} registered successfully.`);
      setShowAddModal(false);
      setAddName('');
      setAddPhone('');
      setAddEmail('');
      setAddCity('');
      setAddAddress('');
      fetchCustomers();
    } catch (err: any) {
      toastError(err.response?.data?.detail || 'Failed to register customer.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-7 pb-16">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#EBE6DC] pb-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-[#526F91] bg-[#EDF2F8] px-2.5 py-1 rounded-full border border-[#C6D4E3]">
              Enterprise CRM Hub
            </span>
            <span className="text-xs text-[#8A8479] font-medium">{customers.length} Registered Patrons</span>
          </div>
          <h1 className="text-2xl font-extrabold text-[#1D1D1B] tracking-tight mt-1">
            Customer Directory (All Branches)
          </h1>
          <p className="text-xs text-[#8A8479] font-medium mt-0.5">
            Centralized patron records, relationship profiles, and showroom footfall tracking
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleToggleSelectAll}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border border-[#E4DFD4] bg-white text-[#5E5A52] hover:bg-[#FAF8F3] transition-colors cursor-pointer"
          >
            <input
              type="checkbox"
              checked={isAllSelected}
              ref={(el) => {
                if (el) el.indeterminate = isSomeSelected;
              }}
              onChange={() => {}}
              className="w-3.5 h-3.5 rounded text-[#16A34A] focus:ring-[#16A34A] cursor-pointer"
            />
            <span>{isAllSelected ? 'Deselect All' : `Select All (${eligibleCustomers.length})`}</span>
          </button>
          <button
            type="button"
            onClick={handleOpenBulkWhatsApp}
            disabled={selectedIds.size === 0}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
              selectedIds.size > 0
                ? 'bg-[#16A34A] text-white hover:bg-[#15803D] shadow-xs'
                : 'bg-[#E5E7EB] text-[#9CA3AF] cursor-not-allowed'
            }`}
          >
            <Send className="w-3.5 h-3.5" />
            <span>Send WhatsApp {selectedIds.size > 0 ? `(${selectedIds.size})` : ''}</span>
          </button>
          <Button
            variant="outline"
            onClick={() => exportCustomerActivitiesToCSV(customers as any, 'Siri_Samruddhi_Admin_Customers_Directory')}
            icon={<Download className="w-4 h-4" />}
          >
            Export CSV
          </Button>
          <Button onClick={() => setShowAddModal(true)} icon={<Plus className="w-4 h-4" />}>
            + Register Customer
          </Button>
        </div>
      </div>

      {selectedIds.size > 0 && (
        <div className="bg-[#18181B] border border-[#3F3F46] rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-white">
          <div className="flex items-center gap-2.5 text-xs font-bold">
            <MessageSquare className="w-4 h-4 text-[#4ADE80]" />
            <span>{selectedIds.size} Customer{selectedIds.size > 1 ? 's' : ''} Selected for WhatsApp</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold text-[#D4D4D8] hover:bg-white/10 cursor-pointer"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={handleOpenBulkWhatsApp}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-extrabold bg-[#16A34A] hover:bg-[#15803D] text-white cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send WhatsApp ({selectedIds.size})</span>
            </button>
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="p-4 bg-white border border-[#E4DFD4] rounded-2xl shadow-xs flex flex-col gap-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-center">
          <div className="relative sm:col-span-2 lg:col-span-2 w-full">
            <Search className="w-4 h-4 text-[#8A8479] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search customers by name, phone, WhatsApp, or visit source..."
              className="w-full pl-10 pr-4 py-2 bg-[#FAF8F3] border border-[#E4DFD4] rounded-xl text-xs text-[#1D1D1B] placeholder-[#8A8479] focus:outline-none focus:border-[#7E22CE]"
            />
          </div>

          <select
            value={branchFilter}
            onChange={(e) => setBranchFilter(e.target.value)}
            className="px-3 py-2 bg-[#FAF8F3] border border-[#E4DFD4] rounded-xl text-xs font-bold text-[#1D1D1B] focus:outline-none cursor-pointer w-full"
          >
            <option value="all">All Branches</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id.toString()}>
                {b.name} Showroom
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 bg-[#FAF8F3] border border-[#E4DFD4] rounded-xl text-xs font-bold text-[#1D1D1B] focus:outline-none cursor-pointer w-full"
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
            className="px-3 py-2 bg-[#FAF8F3] border border-[#E4DFD4] rounded-xl text-xs font-bold text-[#7E22CE] focus:outline-none cursor-pointer w-full"
          >
            <option value="all">All Visit Sources</option>
            <option value="Tele Calling">Tele Calling</option>
            <option value="Social Media">Social Media</option>
            <option value="Direct Walk-in">Direct Walk-in</option>
            <option value="Outdoor Marketing">Outdoor Marketing</option>
            <option value="Reference">Reference</option>
            <option value="Existing Customer">Existing Customer</option>
          </select>

          <select
            value={dateFilter}
            onChange={(e) => {
              setDateFilter(e.target.value);
              if (e.target.value !== 'custom') {
                setFromDate('');
                setToDate('');
              }
            }}
            className="px-3 py-2 bg-[#FAF8F3] border border-[#E4DFD4] rounded-xl text-xs font-bold text-[#1D1D1B] focus:outline-none cursor-pointer w-full"
          >
            <option value="all">All Dates</option>
            <option value="today">Today</option>
            <option value="yesterday">Yesterday</option>
            <option value="this_week">This Week</option>
            <option value="this_month">This Month</option>
            <option value="custom">Custom Range</option>
          </select>

          {dateFilter === 'custom' && (
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="px-2.5 py-1.5 bg-[#FAF8F3] border border-[#E4DFD4] rounded-xl text-xs font-medium"
                title="From Date"
              />
              <span className="text-xs text-[#8A8479] font-bold">to</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="px-2.5 py-1.5 bg-[#FAF8F3] border border-[#E4DFD4] rounded-xl text-xs font-medium"
                title="To Date"
              />
            </div>
          )}

          {(searchTerm || branchFilter !== 'all' || statusFilter !== 'all' || visitSourceFilter !== 'all' || dateFilter !== 'all' || fromDate || toDate) && (
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setBranchFilter('all');
                setStatusFilter('all');
                setVisitSourceFilter('all');
                setDateFilter('all');
                setFromDate('');
                setToDate('');
              }}
              className="px-3 py-2 bg-[#FAF1EC] border border-[#ECCFC0] text-[#B97855] hover:bg-[#F5E2D6] rounded-xl text-xs font-bold cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Customers Table */}
      <div className="bg-white border border-[#E4DFD4] rounded-3xl p-6 shadow-[0_4px_18px_rgba(40,35,25,0.045)]">
        {isLoading ? (
          <LoadingSpinner message="Loading customer directory..." />
        ) : customers.length === 0 ? (
          <div className="space-y-3 text-center">
            <EmptyState
              title="No customers found"
              description={
                branchFilter !== 'all'
                  ? `No customers found for ${branches.find((b) => b.id.toString() === branchFilter)?.name || 'this'} Showroom. Switch to All Branches to see all enterprise records.`
                  : 'No customer records matched your query.'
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
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-xs border-collapse">
              <thead className="bg-black border-b border-[#27272A] text-white uppercase font-bold text-[11px]">
                <tr className="divide-x divide-[#27272A]">
                  <th className="px-3 py-3 w-10 text-center">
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
                  <th className="px-4 py-3">Customer Name</th>
                  <th className="px-4 py-3">Phone & WhatsApp</th>
                  <th className="px-4 py-3">Visit Source</th>
                  <th className="px-4 py-3">Staff</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Origin Showroom</th>
                  <th className="px-4 py-3 text-right">Visit Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D6D0C4] font-medium">
                {customers.map((c) => (
                  <tr key={c.id} className={`divide-x divide-[#E6E1D6] align-top hover:bg-[#FAF8F3] transition-colors ${selectedIds.has(c.id) ? 'bg-[#F0FDF4]/60' : ''}`}>
                    <td className="px-3 py-3.5 text-center">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(c.id)}
                        onChange={() => handleToggleSelectOne(c.id)}
                        disabled={!hasValidPhone(c)}
                        title={hasValidPhone(c) ? 'Select customer for WhatsApp' : 'No valid 10-digit phone'}
                        className="w-4 h-4 rounded text-[#16A34A] border-[#C5D5E6] focus:ring-[#16A34A] cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                      />
                    </td>
                    <td className="px-4 py-3.5 font-bold text-[#1D1D1B]">
                      {c.customer_name || c.full_name || 'Walk-in Customer'}
                      {(c.customers_count || 1) > 1 && (
                        <span className="ml-1.5 px-1.5 py-0.5 rounded bg-[#FAF5FF] border border-[#D8B4FE] text-[#7E22CE] text-[10px]">
                          {c.customers_count} Cust
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-[#5E5A52]">
                      <div>{c.phone_number || c.phone || '—'}</div>
                      {c.whatsapp_number && (
                        <div className="text-[10px] text-[#1E7E34] font-semibold">WA: {c.whatsapp_number}</div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-[#5E5A52]">
                      {c.visit_source ? (
                        <span className="px-2 py-0.5 rounded-md bg-[#FAF5FF] border border-[#E9D5FF] text-[#7E22CE] text-[10px] font-bold">
                          {c.visit_source === 'Direct Walkin' ? 'Direct Walk-in' : c.visit_source}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-[#5E5A52] font-semibold">{c.employee_name || '—'}</td>
                    <td className="px-4 py-3.5">
                      <span className="px-2 py-0.5 rounded-md bg-[#FAF8F3] border border-[#E4DFD4] text-[#1D1D1B] text-[10px] font-bold">
                        {c.status || 'Walkin'}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="whitespace-nowrap inline-flex items-center shrink-0 px-2.5 py-1 rounded-full bg-[#FAF8F3] border border-[#D8B4FE] text-[#7E22CE] font-bold text-[10px]">
                        {c.branch_name || 'Showroom'}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right text-[#8A8479] font-mono">
                      {c.activity_date || (c.created_at ? new Date(c.created_at).toLocaleDateString('en-IN') : '—')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add Customer Modal */}
      {showAddModal && (
        <Modal
          isOpen={true}
          onClose={() => setShowAddModal(false)}
          title="Register Customer"
        >
          <form onSubmit={handleAddCustomer} className="space-y-4">
            <Input
              label="Customer Full Name"
              value={addName}
              onChange={(e) => setAddName(e.target.value)}
              placeholder="Enter customer name"
              required
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="Phone Number"
                value={addPhone}
                onChange={(e) => setAddPhone(e.target.value)}
                placeholder="Enter mobile number"
                required
              />
              <Input
                label="Email Address"
                type="email"
                value={addEmail}
                onChange={(e) => setAddEmail(e.target.value)}
                placeholder="Enter email address"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="City / Locality"
                value={addCity}
                onChange={(e) => setAddCity(e.target.value)}
                placeholder="Enter city"
              />
              <Select
                label="Registered Showroom Branch"
                value={addBranchId}
                onChange={(e) => setAddBranchId(e.target.value)}
                options={branches.map((b) => ({ value: b.id.toString(), label: `${b.name} Showroom` }))}
              />
            </div>

            <Input
              label="Physical Address"
              value={addAddress}
              onChange={(e) => setAddAddress(e.target.value)}
              placeholder="Street, Landmark, Pincode"
            />

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#EBE6DC]">
              <Button type="button" variant="outline" onClick={() => setShowAddModal(false)}>
                Cancel
              </Button>
              <Button type="submit" isLoading={isSubmitting}>
                Save Customer
              </Button>
            </div>
          </form>
        </Modal>
      )}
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
