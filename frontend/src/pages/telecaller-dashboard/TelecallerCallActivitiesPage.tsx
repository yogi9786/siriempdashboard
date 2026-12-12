import React, { useEffect, useState } from 'react';
import {
  PhoneCall,
  CheckCircle2,
  Clock,
  Save,
  Search,
  Bell,
  Trash2,
  FileEdit,
} from 'lucide-react';
import { LoadingSpinner } from '../../components/shared/ui/LoadingSpinner';
import { EmptyState } from '../../components/shared/ui/EmptyState';
import { useToast } from '../../context/ToastContext';
import api from '../../api/client';

export const TelecallerCallActivitiesPage: React.FC = () => {
  const { success, error: toastError } = useToast();

  const [branches, setBranches] = useState<Array<{ id: number; name: string }>>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [drafts, setDrafts] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [searchTerm, setSearchTerm] = useState('');
  const [branchFilter, setBranchFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [selectedUids, setSelectedUids] = useState<Set<string>>(new Set());
  const [notes, setNotes] = useState('');
  const [reminderAt, setReminderAt] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const fetchAll = async () => {
    try {
      setIsLoading(true);
      const params: Record<string, any> = {};
      if (branchFilter !== 'all') params.branch_id = parseInt(branchFilter, 10);
      if (statusFilter !== 'all') params.status = statusFilter;
      if (sourceFilter !== 'all') params.visit_source = sourceFilter;
      if (fromDate) params.from_date = fromDate;
      if (toDate) params.to_date = toDate;
      if (searchTerm.trim()) params.search = searchTerm.trim();

      const [dashRes, draftRes] = await Promise.all([
        api.get('/api/v1/telecaller/dashboard', { params }),
        api.get('/api/v1/telecaller/calls', { params: { call_status: 'DRAFT' } }),
      ]);
      setBranches(dashRes.data?.branches || []);
      setCustomers(dashRes.data?.customers || []);
      setDrafts(draftRes.data || []);
    } catch {
      toastError('Failed to load call activities.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
  }, [branchFilter, statusFilter, sourceFilter, fromDate, toDate, searchTerm]);

  const toggleSelect = (uid: string) => {
    setSelectedUids((prev) => {
      const next = new Set(prev);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedUids.size === customers.length) {
      setSelectedUids(new Set());
    } else {
      setSelectedUids(new Set(customers.map((c) => c.uid)));
    }
  };

  const handleSaveSelected = async (targetStatus: 'DRAFT' | 'PENDING' | 'ATTENDED') => {
    const selected = customers.filter((c) => selectedUids.has(c.uid));
    if (selected.length === 0) {
      toastError('Please select at least one customer.');
      return;
    }
    try {
      setSubmitting(true);
      await api.post('/api/v1/telecaller/calls', {
        items: selected.map((c) => ({
          activity_id: c.activity_id,
          branch_id: c.branch_id,
          branch_name: c.branch_name,
          customer_name: c.customer_name,
          phone_number: c.phone_number,
          whatsapp_number: c.whatsapp_number,
          visit_source: c.visit_source,
          customer_status: c.status,
          staff_name: c.staff_name,
          activity_date: c.activity_date || undefined,
          call_status: targetStatus,
          notes: notes.trim() || undefined,
          reminder_at: reminderAt ? new Date(reminderAt).toISOString() : undefined,
        })),
      });
      success(
        targetStatus === 'DRAFT'
          ? `Saved ${selected.length} customer(s) to Drafts.`
          : targetStatus === 'ATTENDED'
          ? `Marked ${selected.length} call(s) as Attended.`
          : `Added ${selected.length} customer(s) to Pending Calls.`
      );
      setSelectedUids(new Set());
      setNotes('');
      setReminderAt('');
      window.dispatchEvent(new Event('telecaller:reminders-updated'));
      fetchAll();
    } catch (err: any) {
      toastError(err?.response?.data?.detail || 'Failed to save call activity.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePromoteDraft = async (draftId: number, status: 'PENDING' | 'ATTENDED') => {
    try {
      await api.put(`/api/v1/telecaller/calls/${draftId}`, { call_status: status });
      success(`Draft moved to ${status === 'ATTENDED' ? 'Attended Calls' : 'Pending Calls'}.`);
      window.dispatchEvent(new Event('telecaller:reminders-updated'));
      fetchAll();
    } catch {
      toastError('Failed to update draft.');
    }
  };

  const handleDeleteDraft = async (draftId: number) => {
    try {
      await api.delete(`/api/v1/telecaller/calls/${draftId}`);
      success('Draft deleted.');
      window.dispatchEvent(new Event('telecaller:reminders-updated'));
      fetchAll();
    } catch {
      toastError('Failed to delete draft.');
    }
  };

  return (
    <div className="space-y-6 pb-16">
      <div className="border-b border-[#EBE6DC] pb-4">
        <span className="text-xs font-bold text-[#7E22CE] bg-[#F3E8FF] px-2.5 py-1 rounded-full border border-[#D8B4FE]">
          Select Customers • Notes • Reminders • Drafts
        </span>
        <h1 className="text-2xl font-extrabold text-[#1D1D1B] tracking-tight mt-1">Call Activities</h1>
        <p className="text-xs text-[#8A8479] font-medium mt-0.5">
          Filter and select customers from synced logs to save as Draft, schedule Pending Calls, or mark Attended
        </p>
      </div>

      {/* Action Bar for Selected Customers */}
      <div className="bg-white border-2 border-[#D8B4FE] rounded-3xl p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <span className="text-xs font-extrabold text-[#1D1D1B]">
            Selected Customers: <span className="text-[#7E22CE]">{selectedUids.size}</span>
          </span>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              disabled={submitting || selectedUids.size === 0}
              onClick={() => handleSaveSelected('DRAFT')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#EDF2F8] hover:bg-[#DDE6F1] disabled:opacity-50 text-[#526F91] text-xs font-bold cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save as Draft</span>
            </button>
            <button
              type="button"
              disabled={submitting || selectedUids.size === 0}
              onClick={() => handleSaveSelected('PENDING')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FEF3C7] hover:bg-[#FDE68A] disabled:opacity-50 text-[#B45309] text-xs font-bold cursor-pointer"
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Add to Pending Calls</span>
            </button>
            <button
              type="button"
              disabled={submitting || selectedUids.size === 0}
              onClick={() => handleSaveSelected('ATTENDED')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#21845F] hover:bg-[#19684A] disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Mark Call Attended</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-bold text-[#5E5A52] mb-1">Call Notes / Discussion Remarks</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Add call notes, customer interest, follow-up topic..."
              className="w-full px-3.5 py-2 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3] text-xs font-semibold focus:outline-none focus:border-[#7E22CE]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#5E5A52] mb-1 flex items-center gap-1">
              <Bell className="w-3 h-3 text-[#7E22CE]" /> Set Reminder (Optional)
            </label>
            <input
              type="datetime-local"
              value={reminderAt}
              onChange={(e) => setReminderAt(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3] text-xs font-semibold focus:outline-none focus:border-[#7E22CE]"
            />
          </div>
        </div>
      </div>

      {/* Filters + Customer Selector Table */}
      <div className="bg-white border border-[#E4DFD4] rounded-3xl p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-[#8A8479] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filter customers by name, phone, staff..."
              className="w-full pl-8 pr-3 py-2 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3] text-xs font-semibold"
            />
          </div>
          <select value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)} className="px-3 py-2 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3] text-xs font-bold">
            <option value="all">All Branches</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3] text-xs font-bold">
            <option value="all">All Outcomes</option>
            <option value="Sold">Sold</option>
            <option value="Exchange">Exchange</option>
            <option value="In Hold / Follow Up">In Hold / Follow Up</option>
            <option value="Walkin">Walkin</option>
            <option value="Lost">Lost</option>
          </select>
          <select value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)} className="px-3 py-2 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3] text-xs font-bold text-[#7E22CE]">
            <option value="all">All Sources</option>
            <option value="Tele Calling">Tele Calling</option>
            <option value="Social Media">Social Media</option>
            <option value="Direct Walk-in">Direct Walk-in</option>
            <option value="Outdoor Marketing">Outdoor Marketing</option>
            <option value="Reference">Reference</option>
          </select>
          <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="px-2.5 py-1.5 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3] text-xs" />
          <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="px-2.5 py-1.5 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3] text-xs" />
        </div>

        {isLoading ? (
          <LoadingSpinner message="Loading customers..." />
        ) : customers.length === 0 ? (
          <EmptyState title="No customers found" description="Adjust filters to find customers to call." />
        ) : (
          <div className="overflow-x-auto max-h-96 overflow-y-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#FAF8F3] border-b border-[#E4DFD4] text-[#5E5A52] uppercase font-bold text-[10px] sticky top-0">
                <tr>
                  <th className="px-3 py-3 w-8">
                    <input
                      type="checkbox"
                      checked={customers.length > 0 && selectedUids.size === customers.length}
                      onChange={toggleSelectAll}
                      className="rounded cursor-pointer"
                    />
                  </th>
                  <th className="px-3 py-3">Date</th>
                  <th className="px-3 py-3">Customer</th>
                  <th className="px-3 py-3">Phone & WhatsApp</th>
                  <th className="px-3 py-3">Branch & Staff</th>
                  <th className="px-3 py-3">Source</th>
                  <th className="px-3 py-3">Outcome</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EBE6DC] font-medium">
                {customers.map((c) => (
                  <tr key={c.uid} className="hover:bg-[#FAF5FF]">
                    <td className="px-3 py-2.5">
                      <input
                        type="checkbox"
                        checked={selectedUids.has(c.uid)}
                        onChange={() => toggleSelect(c.uid)}
                        className="rounded cursor-pointer"
                      />
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[#5E5A52]">{c.activity_date}</td>
                    <td className="px-3 py-2.5 font-bold text-[#1D1D1B]">
                      <div>{c.customer_name}</div>
                      {c.notes && (
                        <div className="text-[10px] font-normal italic text-[#5E5A52] max-w-[220px] truncate" title={c.notes}>
                          Note: {c.notes}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 font-mono">
                      <div>{c.phone_number || '—'}</div>
                      {c.whatsapp_number && <div className="text-[10px] text-[#21845F]">WA: {c.whatsapp_number}</div>}
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="font-bold text-[#7E22CE]">{c.branch_name}</span>
                      <div className="text-[10px] text-[#5E5A52]">{c.staff_name}</div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div>{c.visit_source || '—'}</div>
                      {(c as any).visit_source_note && (
                        <div className="text-[10px] text-[#5E5A52]">
                          {c.visit_source === 'Reference' ? 'Ref: ' : ''}{(c as any).visit_source_note}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 font-bold">{c.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Saved Drafts Section */}
      <div className="bg-white border border-[#E4DFD4] rounded-3xl p-5 shadow-xs space-y-3">
        <h2 className="text-sm font-extrabold text-[#1D1D1B] flex items-center gap-2">
          <FileEdit className="w-4 h-4 text-[#526F91]" />
          <span>Saved Call Drafts ({drafts.length})</span>
        </h2>
        {drafts.length === 0 ? (
          <p className="text-xs text-[#8A8479] italic">No drafts saved yet. Select customers above and click "Save as Draft".</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#FAF8F3] border-b border-[#E4DFD4] text-[#5E5A52] uppercase font-bold text-[10px]">
                <tr>
                  <th className="px-3 py-2.5">Customer</th>
                  <th className="px-3 py-2.5">Phone / WA</th>
                  <th className="px-3 py-2.5">Branch</th>
                  <th className="px-3 py-2.5">Notes</th>
                  <th className="px-3 py-2.5">Reminder</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EBE6DC] font-medium">
                {drafts.map((d) => (
                  <tr key={d.id} className="hover:bg-[#FAF5FF]">
                    <td className="px-3 py-2.5 font-bold">{d.customer_name}</td>
                    <td className="px-3 py-2.5 font-mono">{d.whatsapp_number || d.phone_number || '—'}</td>
                    <td className="px-3 py-2.5">{d.branch_name || '—'}</td>
                    <td className="px-3 py-2.5 text-[#5E5A52] max-w-xs truncate">{d.notes || '—'}</td>
                    <td className="px-3 py-2.5 font-mono text-[10px]">
                      {d.reminder_at ? new Date(d.reminder_at).toLocaleString('en-IN') : '—'}
                    </td>
                    <td className="px-3 py-2.5 text-right space-x-1.5">
                      <button
                        type="button"
                        onClick={() => handlePromoteDraft(d.id, 'PENDING')}
                        className="px-2 py-1 rounded-lg bg-[#FEF3C7] text-[#B45309] text-[10px] font-bold cursor-pointer"
                      >
                        Move to Pending
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePromoteDraft(d.id, 'ATTENDED')}
                        className="px-2 py-1 rounded-lg bg-[#E8F4EE] text-[#21845F] text-[10px] font-bold cursor-pointer"
                      >
                        Mark Attended
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteDraft(d.id)}
                        className="p-1 rounded-lg text-red-500 hover:bg-red-50 cursor-pointer"
                        title="Delete Draft"
                      >
                        <Trash2 className="w-3.5 h-3.5 inline" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
