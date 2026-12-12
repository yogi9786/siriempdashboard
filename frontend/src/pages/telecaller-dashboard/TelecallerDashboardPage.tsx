import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users,
  PhoneCall,
  CheckCircle2,
  Clock,
  Bell,
  Search,
  Building2,
  Calendar,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import { LoadingSpinner } from '../../components/shared/ui/LoadingSpinner';
import { EmptyState } from '../../components/shared/ui/EmptyState';
import { useToast } from '../../context/ToastContext';
import api from '../../api/client';

interface SyncedCustomer {
  uid: string;
  activity_id: number;
  branch_id: number;
  branch_name: string;
  staff_name: string;
  customer_name: string;
  phone_number?: string;
  whatsapp_number?: string;
  visit_source?: string;
  status: string;
  product_value: number;
  activity_date: string;
  approval_status: string;
  notes?: string;
  existing_call_status?: string;
}

export const TelecallerDashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const { error: toastError } = useToast();

  const [kpis, setKpis] = useState<any>({});
  const [branches, setBranches] = useState<Array<{ id: number; name: string }>>([]);
  const [customers, setCustomers] = useState<SyncedCustomer[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [searchTerm, setSearchTerm] = useState('');
  const [branchFilter, setBranchFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const fetchDashboard = async () => {
    try {
      setIsLoading(true);
      const params: Record<string, any> = {};
      if (branchFilter !== 'all') params.branch_id = parseInt(branchFilter, 10);
      if (statusFilter !== 'all') params.status = statusFilter;
      if (sourceFilter !== 'all') params.visit_source = sourceFilter;
      if (fromDate) params.from_date = fromDate;
      if (toDate) params.to_date = toDate;
      if (searchTerm.trim()) params.search = searchTerm.trim();

      const res = await api.get('/api/v1/telecaller/dashboard', { params });
      setKpis(res.data?.kpis || {});
      setBranches(res.data?.branches || []);
      setCustomers(res.data?.customers || []);
    } catch {
      toastError('Failed to load Customer Follow-Ups dashboard.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboard();
  }, [branchFilter, statusFilter, sourceFilter, fromDate, toDate, searchTerm]);

  return (
    <div className="space-y-6 pb-16">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#EBE6DC] pb-5">
        <div>
          <span className="text-xs font-bold text-[#7E22CE] bg-[#F3E8FF] px-2.5 py-1 rounded-full border border-[#D8B4FE]">
            Automatic Customer Logs Sync
          </span>
          <h1 className="text-2xl font-extrabold text-[#1D1D1B] tracking-tight mt-1">
            Customer Follow-Ups Dashboard
          </h1>
          <p className="text-xs text-[#8A8479] font-medium mt-0.5">
            All customers logged by showroom staff and managers, synced automatically for follow-up calls
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={fetchDashboard}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-[#E4DFD4] text-xs font-bold text-[#1D1D1B] hover:border-[#7E22CE] cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#7E22CE]" />
            <span>Sync Now</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/telecaller/call-activities')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#7E22CE] hover:bg-[#6B21A8] text-white text-xs font-bold cursor-pointer shadow-xs"
          >
            <PhoneCall className="w-3.5 h-3.5" />
            <span>Start Call Activity</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white border border-[#E4DFD4] rounded-2xl p-4 shadow-2xs">
          <div className="flex items-center justify-between text-[#7E22CE]">
            <span className="text-[10px] font-bold uppercase text-[#5E5A52]">Synced Customers</span>
            <Users className="w-4 h-4" />
          </div>
          <p className="text-2xl font-black text-[#1D1D1B] mt-1">{kpis.total_customers ?? 0}</p>
        </div>
        <div className="bg-white border border-[#E4DFD4] rounded-2xl p-4 shadow-2xs">
          <div className="flex items-center justify-between text-[#D97706]">
            <span className="text-[10px] font-bold uppercase text-[#5E5A52]">In Hold / Follow Up</span>
            <Clock className="w-4 h-4" />
          </div>
          <p className="text-2xl font-black text-[#D97706] mt-1">{kpis.in_hold_customers ?? 0}</p>
        </div>
        <div
          onClick={() => navigate('/telecaller/attended-calls')}
          className="bg-[#E8F4EE] border border-[#C5E3D5] rounded-2xl p-4 shadow-2xs cursor-pointer"
        >
          <div className="flex items-center justify-between text-[#21845F]">
            <span className="text-[10px] font-bold uppercase">Attended Calls</span>
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <p className="text-2xl font-black text-[#21845F] mt-1">{kpis.attended_calls ?? 0}</p>
        </div>
        <div
          onClick={() => navigate('/telecaller/pending-calls')}
          className="bg-[#FEF3C7] border border-[#FDE68A] rounded-2xl p-4 shadow-2xs cursor-pointer"
        >
          <div className="flex items-center justify-between text-[#B45309]">
            <span className="text-[10px] font-bold uppercase">Pending Calls</span>
            <Clock className="w-4 h-4" />
          </div>
          <p className="text-2xl font-black text-[#B45309] mt-1">{kpis.pending_calls ?? 0}</p>
        </div>
        <div
          onClick={() => navigate('/telecaller/call-activities')}
          className="bg-white border border-[#E4DFD4] rounded-2xl p-4 shadow-2xs cursor-pointer"
        >
          <div className="flex items-center justify-between text-[#526F91]">
            <span className="text-[10px] font-bold uppercase text-[#5E5A52]">Saved Drafts</span>
            <PhoneCall className="w-4 h-4" />
          </div>
          <p className="text-2xl font-black text-[#526F91] mt-1">{kpis.draft_calls ?? 0}</p>
        </div>
        <div className="bg-white border border-[#E4DFD4] rounded-2xl p-4 shadow-2xs">
          <div className="flex items-center justify-between text-[#DC2626]">
            <span className="text-[10px] font-bold uppercase text-[#5E5A52]">Due Reminders</span>
            <Bell className="w-4 h-4" />
          </div>
          <p className="text-2xl font-black text-[#DC2626] mt-1">{kpis.due_reminders ?? 0}</p>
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
            placeholder="Search customer, phone, WhatsApp, staff..."
            className="w-full pl-8 pr-3 py-2 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3] text-xs font-semibold text-[#1D1D1B] focus:outline-none focus:border-[#7E22CE]"
          />
        </div>
        <select
          value={branchFilter}
          onChange={(e) => setBranchFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3] text-xs font-bold cursor-pointer"
        >
          <option value="all">All Branches</option>
          {branches.map((b) => (
            <option key={b.id} value={b.id}>{b.name}</option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3] text-xs font-bold cursor-pointer"
        >
          <option value="all">All Outcomes</option>
          <option value="Sold">Sold</option>
          <option value="Exchange">Exchange</option>
          <option value="In Hold / Follow Up">In Hold / Follow Up</option>
          <option value="Walkin">Walkin</option>
          <option value="Lost">Lost</option>
        </select>
        <select
          value={sourceFilter}
          onChange={(e) => setSourceFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3] text-xs font-bold text-[#7E22CE] cursor-pointer"
        >
          <option value="all">All Visit Sources</option>
          <option value="Tele Calling">Tele Calling</option>
          <option value="Social Media">Social Media</option>
          <option value="Direct Walk-in">Direct Walk-in</option>
          <option value="Outdoor Marketing">Outdoor Marketing</option>
          <option value="Reference">Reference</option>
        </select>
        <div className="flex items-center gap-1.5">
          <Calendar className="w-3.5 h-3.5 text-[#8A8479]" />
          <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="px-2 py-1.5 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3] text-xs" />
          <span className="text-[11px] text-[#8A8479] font-bold">to</span>
          <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="px-2 py-1.5 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3] text-xs" />
        </div>
      </div>

      {/* Synced Customer Follow-Ups Table */}
      <div className="bg-white border border-[#E4DFD4] rounded-3xl p-6 shadow-xs">
        {isLoading ? (
          <LoadingSpinner message="Syncing customer logs..." />
        ) : customers.length === 0 ? (
          <EmptyState title="No customers found" description="No synced customer logs match your filters." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#FAF8F3] border-b border-[#E4DFD4] text-[#5E5A52] uppercase font-bold text-[10px]">
                <tr>
                  <th className="px-3 py-3">Visit Date</th>
                  <th className="px-3 py-3">Customer</th>
                  <th className="px-3 py-3">Phone & WhatsApp</th>
                  <th className="px-3 py-3">Branch & Staff</th>
                  <th className="px-3 py-3">Visit Source</th>
                  <th className="px-3 py-3">Outcome</th>
                  <th className="px-3 py-3">Call Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EBE6DC] font-medium">
                {customers.map((c) => (
                  <tr key={c.uid} className="hover:bg-[#FAF5FF] transition-colors">
                    <td className="px-3 py-3 font-mono text-[#5E5A52] whitespace-nowrap">{c.activity_date}</td>
                    <td className="px-3 py-3 font-bold text-[#1D1D1B]">
                      <div>{c.customer_name}</div>
                      {c.notes && (
                        <div className="text-[10px] font-normal italic text-[#5E5A52] max-w-[220px] truncate" title={c.notes}>
                          Note: {c.notes}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 font-mono">
                      <div>{c.phone_number || '—'}</div>
                      {c.whatsapp_number && <div className="text-[10px] text-[#21845F] font-semibold">WA: {c.whatsapp_number}</div>}
                    </td>
                    <td className="px-3 py-3">
                      <span className="inline-flex items-center gap-1 font-bold text-[#7E22CE]">
                        <Building2 className="w-3 h-3" /> {c.branch_name}
                      </span>
                      <div className="text-[10px] text-[#5E5A52]">Staff: {c.staff_name}</div>
                    </td>
                    <td className="px-3 py-3">
                      {c.visit_source ? (
                        <div>
                          <span className="px-2 py-0.5 rounded-md bg-[#FAF5FF] border border-[#E9D5FF] text-[#7E22CE] text-[10px] font-bold">
                            {c.visit_source}
                          </span>
                          {(c as any).visit_source_note && (
                            <div className="text-[10px] text-[#5E5A52] mt-0.5">
                              {c.visit_source === 'Reference' ? 'Ref: ' : ''}{(c as any).visit_source_note}
                            </div>
                          )}
                        </div>
                      ) : '—'}
                    </td>
                    <td className="px-3 py-3">
                      <span className="px-2 py-0.5 rounded-md bg-[#FAF8F3] border border-[#E4DFD4] text-[10px] font-bold">
                        {c.status}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      {c.existing_call_status === 'ATTENDED' ? (
                        <span className="px-2 py-0.5 rounded-full bg-[#E8F4EE] text-[#21845F] text-[10px] font-bold">Attended</span>
                      ) : c.existing_call_status === 'PENDING' ? (
                        <span className="px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#B45309] text-[10px] font-bold">Pending</span>
                      ) : c.existing_call_status === 'DRAFT' ? (
                        <span className="px-2 py-0.5 rounded-full bg-[#EDF2F8] text-[#526F91] text-[10px] font-bold">Draft</span>
                      ) : (
                        <span className="text-[#8A8479] text-[10px]">Not Logged</span>
                      )}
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
