import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Search,
  PhoneCall,
  Bell,
  Edit3,
  Trash2,
} from 'lucide-react';
import { LoadingSpinner } from '../../components/shared/ui/LoadingSpinner';
import { EmptyState } from '../../components/shared/ui/EmptyState';
import { Modal } from '../../components/shared/ui/Modal';
import { useToast } from '../../context/ToastContext';
import api from '../../api/client';

interface TelecallerCallsListPageProps {
  mode: 'ATTENDED' | 'PENDING';
}

export const TelecallerCallsListPage: React.FC<TelecallerCallsListPageProps> = ({ mode }) => {
  const { success, error: toastError } = useToast();

  const [calls, setCalls] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [editingCall, setEditingCall] = useState<any | null>(null);
  const [editNotes, setEditNotes] = useState('');
  const [editReminder, setEditReminder] = useState('');
  const [editStatus, setEditStatus] = useState<'PENDING' | 'ATTENDED' | 'DRAFT'>(mode);

  const fetchCalls = async () => {
    try {
      setIsLoading(true);
      const params: Record<string, any> = { call_status: mode };
      if (searchTerm.trim()) params.search = searchTerm.trim();
      if (fromDate) params.from_date = fromDate;
      if (toDate) params.to_date = toDate;

      const res = await api.get('/api/v1/telecaller/calls', { params });
      setCalls(res.data || []);
    } catch {
      toastError(`Failed to load ${mode.toLowerCase()} calls.`);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchCalls();
  }, [mode, searchTerm, fromDate, toDate]);

  const handleMarkAttended = async (id: number) => {
    try {
      await api.put(`/api/v1/telecaller/calls/${id}`, { call_status: 'ATTENDED' });
      success('Call marked as Attended.');
      window.dispatchEvent(new Event('telecaller:reminders-updated'));
      fetchCalls();
    } catch {
      toastError('Failed to update call.');
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await api.delete(`/api/v1/telecaller/calls/${id}`);
      success('Call record deleted.');
      window.dispatchEvent(new Event('telecaller:reminders-updated'));
      fetchCalls();
    } catch {
      toastError('Failed to delete call record.');
    }
  };

  const openEdit = (c: any) => {
    setEditingCall(c);
    setEditNotes(c.notes || '');
    setEditStatus(c.call_status || mode);
    setEditReminder(c.reminder_at ? new Date(c.reminder_at).toISOString().slice(0, 16) : '');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCall) return;
    try {
      await api.put(`/api/v1/telecaller/calls/${editingCall.id}`, {
        call_status: editStatus,
        notes: editNotes,
        reminder_at: editReminder ? new Date(editReminder).toISOString() : undefined,
      });
      success('Call record updated.');
      setEditingCall(null);
      window.dispatchEvent(new Event('telecaller:reminders-updated'));
      fetchCalls();
    } catch {
      toastError('Failed to update call record.');
    }
  };

  return (
    <div className="space-y-6 pb-16">
      <div className="border-b border-[#EBE6DC] pb-4 flex items-center justify-between flex-wrap gap-3">
        <div>
          <span
            className={`text-xs font-bold px-2.5 py-1 rounded-full border ${
              mode === 'ATTENDED'
                ? 'bg-[#E8F4EE] text-[#21845F] border-[#C5E3D5]'
                : 'bg-[#FEF3C7] text-[#B45309] border-[#FDE68A]'
            }`}
          >
            {mode === 'ATTENDED' ? 'Completed Follow-Ups' : 'Scheduled & Pending Follow-Ups'}
          </span>
          <h1 className="text-2xl font-extrabold text-[#1D1D1B] tracking-tight mt-1 flex items-center gap-2">
            {mode === 'ATTENDED' ? (
              <CheckCircle2 className="w-6 h-6 text-[#21845F]" />
            ) : (
              <Clock className="w-6 h-6 text-[#D97706]" />
            )}
            <span>{mode === 'ATTENDED' ? 'Attended Calls' : 'Pending Calls'} ({calls.length})</span>
          </h1>
        </div>
      </div>

      {/* Filters */}
      <div className="p-4 bg-white border border-[#E4DFD4] rounded-2xl shadow-xs flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-[#8A8479] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search customer, phone, notes..."
            className="w-full pl-8 pr-3 py-2 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3] text-xs font-semibold"
          />
        </div>
        <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="px-2.5 py-1.5 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3] text-xs" />
        <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="px-2.5 py-1.5 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3] text-xs" />
      </div>

      {/* Table */}
      <div className="bg-white border border-[#E4DFD4] rounded-3xl p-5 shadow-xs">
        {isLoading ? (
          <LoadingSpinner message={`Loading ${mode.toLowerCase()} calls...`} />
        ) : calls.length === 0 ? (
          <EmptyState
            title={`No ${mode.toLowerCase()} calls`}
            description={
              mode === 'ATTENDED'
                ? 'Calls marked as attended will appear here.'
                : 'No pending follow-up calls right now.'
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#FAF8F3] border-b border-[#E4DFD4] text-[#5E5A52] uppercase font-bold text-[10px]">
                <tr>
                  <th className="px-3 py-3">Customer</th>
                  <th className="px-3 py-3">Phone / WhatsApp</th>
                  <th className="px-3 py-3">Branch & Staff</th>
                  <th className="px-3 py-3">Notes</th>
                  <th className="px-3 py-3">{mode === 'ATTENDED' ? 'Attended On' : 'Reminder'}</th>
                  <th className="px-3 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EBE6DC] font-medium">
                {calls.map((c) => (
                  <tr key={c.id} className="hover:bg-[#FAF5FF]">
                    <td className="px-3 py-3 font-bold text-[#1D1D1B]">{c.customer_name}</td>
                    <td className="px-3 py-3 font-mono">
                      <a href={`tel:${c.phone_number || c.whatsapp_number}`} className="text-[#7E22CE] hover:underline inline-flex items-center gap-1">
                        <PhoneCall className="w-3 h-3" />
                        {c.whatsapp_number || c.phone_number || '—'}
                      </a>
                    </td>
                    <td className="px-3 py-3">
                      <span className="font-bold text-[#7E22CE]">{c.branch_name || '—'}</span>
                      <div className="text-[10px] text-[#5E5A52]">{c.staff_name || '—'}</div>
                    </td>
                    <td className="px-3 py-3 max-w-xs text-[#5E5A52]">{c.notes || '—'}</td>
                    <td className="px-3 py-3 font-mono text-[11px]">
                      {mode === 'ATTENDED'
                        ? (c.attended_at ? new Date(c.attended_at).toLocaleString('en-IN') : '—')
                        : (c.reminder_at ? (
                          <span className="inline-flex items-center gap-1 text-[#B45309] font-bold">
                            <Bell className="w-3 h-3" />
                            {new Date(c.reminder_at).toLocaleString('en-IN')}
                          </span>
                        ) : '—')}
                    </td>
                    <td className="px-3 py-3 text-right space-x-1.5 whitespace-nowrap">
                      {mode === 'PENDING' && (
                        <button
                          type="button"
                          onClick={() => handleMarkAttended(c.id)}
                          className="px-2.5 py-1 rounded-lg bg-[#E8F4EE] hover:bg-[#D1FAE5] text-[#21845F] text-[10px] font-bold cursor-pointer"
                        >
                          Mark Attended
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEdit(c)}
                        className="p-1.5 rounded-lg bg-[#FAF8F3] hover:bg-[#F3E8FF] text-[#7E22CE] cursor-pointer"
                        title="Edit Notes / Reminder"
                      >
                        <Edit3 className="w-3.5 h-3.5 inline" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(c.id)}
                        className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 cursor-pointer"
                        title="Delete"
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

      {editingCall && (
        <Modal isOpen={true} onClose={() => setEditingCall(null)} title={`Update Call — ${editingCall.customer_name}`}>
          <form onSubmit={handleSaveEdit} className="space-y-4 text-xs">
            <div>
              <label className="block font-bold text-[#1D1D1B] mb-1">Call Status</label>
              <select
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as any)}
                className="w-full px-3 py-2 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3] font-bold"
              >
                <option value="PENDING">Pending</option>
                <option value="ATTENDED">Attended</option>
                <option value="DRAFT">Draft</option>
              </select>
            </div>
            <div>
              <label className="block font-bold text-[#1D1D1B] mb-1">Notes</label>
              <textarea
                rows={3}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3]"
              />
            </div>
            <div>
              <label className="block font-bold text-[#1D1D1B] mb-1">Reminder Date & Time</label>
              <input
                type="datetime-local"
                value={editReminder}
                onChange={(e) => setEditReminder(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3]"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#7E22CE] hover:bg-[#6B21A8] text-white font-bold cursor-pointer"
            >
              Save Changes
            </button>
          </form>
        </Modal>
      )}
    </div>
  );
};
