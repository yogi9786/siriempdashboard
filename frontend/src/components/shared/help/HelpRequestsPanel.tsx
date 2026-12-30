import React, { useEffect, useState } from 'react';
import { CheckCircle2, Clock, HelpCircle, Loader2, RefreshCw } from 'lucide-react';
import api from '../../../api/client';
import { useToast } from '../../../context/ToastContext';

interface HelpTicket {
  id: number;
  employee_name: string;
  employee_code: string;
  branch_name: string;
  target_portal: string;
  subject: string;
  message: string;
  status: string;
  admin_note?: string;
  created_at?: string | null;
}

interface HelpRequestsPanelProps {
  portal: 'HR' | 'DEVELOPER';
}

export const HelpRequestsPanel: React.FC<HelpRequestsPanelProps> = ({ portal }) => {
  const { success, error: toastError } = useToast();
  const [tickets, setTickets] = useState<HelpTicket[]>([]);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'OPEN' | 'RESOLVED'>('ALL');
  const [isLoading, setIsLoading] = useState(true);
  const [resolvingId, setResolvingId] = useState<number | null>(null);
  const [replyNotes, setReplyNotes] = useState<Record<number, string>>({});

  const endpointPrefix = portal === 'HR' ? '/api/v1/hr/help-requests' : '/api/v1/developer/help-requests';

  const fetchTickets = async () => {
    try {
      setIsLoading(true);
      const params = statusFilter !== 'ALL' ? { status: statusFilter } : {};
      const res = await api.get<HelpTicket[]>(endpointPrefix, { params });
      setTickets(Array.isArray(res.data) ? res.data : []);
    } catch {
      toastError('Failed to load employee help requests.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchTickets();
  }, [statusFilter, portal]);

  const handleResolve = async (ticketId: number) => {
    try {
      setResolvingId(ticketId);
      await api.patch(`${endpointPrefix}/${ticketId}/resolve`, {
        admin_note: (replyNotes[ticketId] || '').trim() || null,
      });
      success('Help request marked as resolved.');
      fetchTickets();
    } catch (err: any) {
      toastError(err?.response?.data?.detail || 'Failed to resolve help request.');
    } finally {
      setResolvingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-[#E4DFD4] rounded-2xl p-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#FAF8F3] border border-[#E4DFD4] flex items-center justify-center text-[#B45309]">
            <HelpCircle className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-[#1D1D1B]">
              Help Center ({portal === 'HR' ? 'HR Dashboard' : 'Developer Dashboard'})
            </h2>
            <p className="text-[11px] text-[#6B6559]">Messages submitted by employees from their Profile Help form</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {(['ALL', 'OPEN', 'RESOLVED'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                statusFilter === s
                  ? 'bg-[#1D1D1B] text-[#F5C563]'
                  : 'bg-[#FAF8F3] border border-[#E4DFD4] text-[#5E5A52] hover:bg-[#EFECE4]'
              }`}
            >
              {s === 'ALL' ? 'All' : s === 'OPEN' ? 'Open' : 'Resolved'}
            </button>
          ))}
          <button
            type="button"
            onClick={fetchTickets}
            className="p-2 rounded-xl bg-[#FAF8F3] border border-[#E4DFD4] text-[#1D1D1B] hover:bg-[#EFECE4] cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="py-12 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#C6A45C]" />
        </div>
      ) : tickets.length === 0 ? (
        <div className="bg-white border border-[#E4DFD4] rounded-2xl p-10 text-center text-xs text-[#7C776E]">
          No help requests found for {portal === 'HR' ? 'HR' : 'Developer'} support.
        </div>
      ) : (
        <div className="space-y-3">
          {tickets.map((t) => (
            <div key={t.id} className="bg-white border border-[#E4DFD4] rounded-2xl p-4 sm:p-5 space-y-3 shadow-2xs">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-extrabold text-[#1D1D1B]">{t.subject}</span>
                    {t.status === 'RESOLVED' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                        <CheckCircle2 className="w-3 h-3" /> Resolved
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-700 text-[10px] font-bold">
                        <Clock className="w-3 h-3" /> Open
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#6B6559] mt-0.5">
                    From <strong className="text-[#1D1D1B]">{t.employee_name}</strong> ({t.employee_code}) • {t.branch_name}
                    {t.created_at ? ` • ${new Date(t.created_at).toLocaleString('en-IN')}` : ''}
                  </p>
                </div>
              </div>

              <p className="text-xs text-[#1D1D1B] bg-[#FAF8F3] border border-[#E4DFD4] rounded-xl p-3 whitespace-pre-wrap">
                {t.message}
              </p>

              {t.status === 'RESOLVED' ? (
                t.admin_note ? (
                  <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
                    <strong>Resolution Note:</strong> {t.admin_note}
                  </p>
                ) : null
              ) : (
                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  <input
                    type="text"
                    value={replyNotes[t.id] || ''}
                    onChange={(e) => setReplyNotes((prev) => ({ ...prev, [t.id]: e.target.value }))}
                    placeholder="Optional reply / resolution note..."
                    className="flex-1 text-xs bg-[#FAF8F3] border border-[#E4DFD4] rounded-xl px-3 py-2"
                  />
                  <button
                    type="button"
                    onClick={() => handleResolve(t.id)}
                    disabled={resolvingId === t.id}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#21845F] hover:bg-[#19694B] text-white text-xs font-bold cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    {resolvingId === t.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                    <span>Mark Resolved</span>
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
