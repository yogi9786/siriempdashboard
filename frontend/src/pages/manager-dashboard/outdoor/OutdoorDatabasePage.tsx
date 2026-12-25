import React, { useEffect, useState } from 'react';
import {
  Database,
  Search,
  RefreshCw,
  Calendar,
  MapPin,
  Users,
  ChevronDown,
  ChevronRight,
  Phone,
  CheckCircle2,
} from 'lucide-react';
import api from '../../../api/client';
import { useToast } from '../../../context/ToastContext';
import { LoadingSpinner } from '../../../components/shared/ui/LoadingSpinner';
import { EmptyState } from '../../../components/shared/ui/EmptyState';

interface OutdoorDutyDbRow {
  id: number;
  date: string | null;
  employee_id: number;
  employee_name: string;
  employee_code: string;
  area: string;
  scheme_name: string;
  status: string;
  customers_attended_count: number;
  converted_customers_count: number;
  google_ratings_count: number;
  notes: string;
  customer_entries: Array<{
    id: number;
    customer_name: string;
    phone: string;
    status: string;
    interested_in: string;
    notes: string;
    follow_up_date: string | null;
  }>;
  activity_entries: Array<{
    id: number;
    area: string;
    scheme_name: string;
    customers_generated: number;
    customers_attended: number;
    converted_customers: number;
    notes: string;
  }>;
  scheme_entries: Array<{
    id: number;
    scheme_name: string;
    area: string;
    notes: string;
  }>;
}

interface OutdoorCustomerDbRow {
  id: number;
  date: string | null;
  employee_id: number;
  employee_name: string;
  employee_code: string;
  customer_name: string;
  phone: string;
  status: string;
  interested_in: string;
  follow_up_date: string | null;
  notes: string;
}

export const OutdoorDatabasePage: React.FC = () => {
  const { error: toastError } = useToast();
  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [employeeId, setEmployeeId] = useState('all');
  const [employees, setEmployees] = useState<Array<{ id: number; full_name: string; employee_code: string }>>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [summary, setSummary] = useState<any>(null);
  const [duties, setDuties] = useState<OutdoorDutyDbRow[]>([]);
  const [customers, setCustomers] = useState<OutdoorCustomerDbRow[]>([]);
  const [expandedDutyId, setExpandedDutyId] = useState<number | null>(null);
  const [activeView, setActiveView] = useState<'duties' | 'customers'>('duties');

  useEffect(() => {
    api
      .get('/api/v1/outdoor-marketing/employees')
      .then((r) => setEmployees(Array.isArray(r.data) ? r.data : []))
      .catch(() => {});
  }, []);

  const fetchDatabase = async () => {
    try {
      setIsLoading(true);
      const params: Record<string, any> = {};
      if (fromDate) params.from_date = fromDate;
      if (toDate) params.to_date = toDate;
      if (employeeId !== 'all') params.employee_id = parseInt(employeeId, 10);
      if (search.trim()) params.search = search.trim();
      const res = await api.get('/api/v1/outdoor-marketing/database', { params });
      setSummary(res.data?.summary || null);
      setDuties(Array.isArray(res.data?.duties) ? res.data.duties : []);
      setCustomers(Array.isArray(res.data?.customers) ? res.data.customers : []);
    } catch {
      toastError('Failed to fetch outdoor database.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchDatabase();
  }, [fromDate, toDate, employeeId, search]);

  return (
    <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-5 sm:space-y-6 pb-16">
      <div className="bg-black text-white rounded-2xl sm:rounded-3xl border border-[#27272A] p-5 sm:p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#064E3B]/60 border border-[#10B981]/40 text-[#A7F3D0] text-[11px] font-bold mb-2">
            <Database className="w-3.5 h-3.5" />
            <span>Outdoor Marketing Records</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">Outdoor Database</h1>
          <p className="text-xs text-[#A1A1AA] mt-0.5">
            Complete log of who went for outdoor marketing, dates, areas visited, and all customer &amp; activity entries.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchDatabase}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#18181B] hover:bg-[#27272A] border border-[#3F3F46] text-xs font-bold text-white cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white border border-[#E4DFD4] rounded-2xl p-4 shadow-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-center">
        <div className="relative">
          <Search className="w-4 h-4 text-[#8A8479] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search staff, area, customer..."
            className="w-full pl-9 pr-3 py-2 bg-[#FAF8F3] border border-[#E4DFD4] rounded-xl text-xs"
          />
        </div>

        <select
          value={employeeId}
          onChange={(e) => setEmployeeId(e.target.value)}
          className="px-3 py-2 bg-[#FAF8F3] border border-[#E4DFD4] rounded-xl text-xs font-bold cursor-pointer"
        >
          <option value="all">All Outdoor Staff</option>
          {employees.map((e) => (
            <option key={e.id} value={e.id.toString()}>
              {e.full_name} ({e.employee_code})
            </option>
          ))}
        </select>

        <div className="flex items-center gap-1.5 sm:col-span-2 lg:col-span-2">
          <Calendar className="w-3.5 h-3.5 text-[#8A8479] shrink-0" />
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="w-full px-2.5 py-1.5 bg-[#FAF8F3] border border-[#E4DFD4] rounded-xl text-xs"
          />
          <span className="text-xs text-[#8A8479]">to</span>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="w-full px-2.5 py-1.5 bg-[#FAF8F3] border border-[#E4DFD4] rounded-xl text-xs"
          />
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveView('duties')}
            className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold cursor-pointer ${
              activeView === 'duties' ? 'bg-black text-white' : 'bg-[#FAF8F3] text-[#5E5A52] border border-[#E4DFD4]'
            }`}
          >
            By Date ({duties.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveView('customers')}
            className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold cursor-pointer ${
              activeView === 'customers' ? 'bg-black text-white' : 'bg-[#FAF8F3] text-[#5E5A52] border border-[#E4DFD4]'
            }`}
          >
            All Entries ({customers.length})
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white border border-[#E4DFD4] rounded-2xl p-4 shadow-xs">
            <span className="text-[10px] font-bold uppercase text-[#8A8479]">Outdoor Visits</span>
            <p className="text-2xl font-black text-[#1D1D1B] mt-1">{summary.total_duties ?? 0}</p>
          </div>
          <div className="bg-white border border-[#E4DFD4] rounded-2xl p-4 shadow-xs">
            <span className="text-[10px] font-bold uppercase text-[#8A8479]">Staff Participated</span>
            <p className="text-2xl font-black text-[#2563EB] mt-1">{summary.unique_employees ?? 0}</p>
          </div>
          <div className="bg-white border border-[#E4DFD4] rounded-2xl p-4 shadow-xs">
            <span className="text-[10px] font-bold uppercase text-[#8A8479]">Customer Entries</span>
            <p className="text-2xl font-black text-[#7E22CE] mt-1">{summary.total_customer_entries ?? 0}</p>
          </div>
          <div className="bg-white border border-[#E4DFD4] rounded-2xl p-4 shadow-xs">
            <span className="text-[10px] font-bold uppercase text-[#8A8479]">Converted / Closed</span>
            <p className="text-2xl font-black text-[#15803D] mt-1">{summary.converted_count ?? 0}</p>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="bg-white border border-[#E4DFD4] rounded-2xl sm:rounded-3xl overflow-hidden shadow-xs">
        {isLoading ? (
          <div className="p-10">
            <LoadingSpinner message="Loading outdoor database..." />
          </div>
        ) : activeView === 'duties' ? (
          duties.length === 0 ? (
            <div className="p-10">
              <EmptyState title="No outdoor visits found" description="No outdoor duties matched your filters." />
            </div>
          ) : (
            <>
              <div className="md:hidden divide-y divide-[#E6E1D6]">
                {duties.map((d) => {
                  const isExp = expandedDutyId === d.id;
                  const entryCount = d.customer_entries.length + d.activity_entries.length + d.scheme_entries.length;
                  return (
                    <div key={d.id} className="p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-bold text-sm text-[#1D1D1B]">{d.employee_name}</p>
                          <p className="text-[11px] font-mono text-[#536B8A]">
                            {d.date || '—'} • {d.employee_code}
                          </p>
                        </div>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#E8F4EE] text-[#15803D]">
                          {d.status}
                        </span>
                      </div>
                      <p className="text-xs text-[#5E5A52] flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                        <span>{d.area}</span>
                      </p>
                      <button
                        type="button"
                        onClick={() => setExpandedDutyId(isExp ? null : d.id)}
                        className="w-full py-2 px-3 rounded-xl bg-[#FAF8F3] border border-[#E4DFD4] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        {isExp ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                        <span>{isExp ? 'Hide' : 'View'} Entries ({entryCount})</span>
                      </button>
                      {isExp && (
                        <div className="space-y-2 pt-1">
                          {d.customer_entries.map((c) => (
                            <div key={c.id} className="p-2.5 rounded-xl bg-[#FAF8F3] border border-[#E4DFD4] text-xs">
                              <div className="flex justify-between font-bold">
                                <span>{c.customer_name}</span>
                                <span className="text-[#21845F]">{c.status}</span>
                              </div>
                              {c.phone && <p className="text-[11px] font-mono text-[#6B6559]">{c.phone}</p>}
                              {c.notes && <p className="text-[11px] text-[#5E5A52] mt-1">{c.notes}</p>}
                            </div>
                          ))}
                          {entryCount === 0 && (
                            <p className="text-xs text-[#8A8479] italic">No individual entries logged for this duty.</p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full min-w-[880px] text-left text-xs border-collapse">
                  <thead className="bg-black text-white uppercase font-bold text-[11px]">
                    <tr>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Employee</th>
                      <th className="px-4 py-3">Area</th>
                      <th className="px-4 py-3 text-center">Attended</th>
                      <th className="px-4 py-3 text-center">Converted</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Entries</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6E1D6]">
                    {duties.map((d) => {
                      const isExp = expandedDutyId === d.id;
                      const entryCount = d.customer_entries.length + d.activity_entries.length + d.scheme_entries.length;
                      return (
                        <React.Fragment key={d.id}>
                          <tr className="hover:bg-[#FAF8F3]">
                            <td className="px-4 py-3 font-mono text-[#5E5A52]">{d.date || '—'}</td>
                            <td className="px-4 py-3">
                              <p className="font-bold text-[#1D1D1B]">{d.employee_name}</p>
                              <p className="text-[10px] font-mono text-[#536B8A]">{d.employee_code}</p>
                            </td>
                            <td className="px-4 py-3 font-semibold text-[#1D1D1B]">{d.area}</td>
                            <td className="px-4 py-3 text-center font-bold">{d.customers_attended_count}</td>
                            <td className="px-4 py-3 text-center font-bold text-[#15803D]">{d.converted_customers_count}</td>
                            <td className="px-4 py-3">
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#E8F4EE] text-[#15803D]">
                                {d.status}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right">
                              <button
                                type="button"
                                onClick={() => setExpandedDutyId(isExp ? null : d.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FAF8F3] hover:bg-[#EFEBE1] border border-[#E4DFD4] text-[11px] font-bold cursor-pointer"
                              >
                                {isExp ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                                <span>Details ({entryCount})</span>
                              </button>
                            </td>
                          </tr>
                          {isExp && (
                            <tr>
                              <td colSpan={7} className="bg-[#FAF8F3] px-6 py-4 space-y-3">
                                {d.notes && (
                                  <p className="text-xs text-[#5E5A52]">
                                    <strong className="text-[#1D1D1B]">Duty Notes:</strong> {d.notes}
                                  </p>
                                )}
                                {d.customer_entries.length > 0 && (
                                  <div className="rounded-xl border border-[#E4DFD4] bg-white overflow-hidden">
                                    <div className="px-3 py-2 bg-[#F4F1EA] text-[11px] font-bold text-[#5E5A52]">
                                      Customer Entries ({d.customer_entries.length})
                                    </div>
                                    <table className="w-full text-left text-[11px]">
                                      <tbody className="divide-y divide-[#F0ECE1]">
                                        {d.customer_entries.map((c) => (
                                          <tr key={c.id}>
                                            <td className="px-3 py-2 font-bold text-[#1D1D1B]">{c.customer_name}</td>
                                            <td className="px-3 py-2 font-mono text-[#536B8A]">{c.phone || '—'}</td>
                                            <td className="px-3 py-2 font-semibold text-[#15803D]">{c.status}</td>
                                            <td className="px-3 py-2 text-[#5E5A52]">{c.interested_in || '—'}</td>
                                            <td className="px-3 py-2 text-[#5E5A52]">{c.notes || '—'}</td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                )}
                                {d.activity_entries.length > 0 && (
                                  <div className="rounded-xl border border-[#E4DFD4] bg-white p-3 space-y-1.5">
                                    <p className="text-[11px] font-bold text-[#5E5A52]">Activity Logs</p>
                                    {d.activity_entries.map((a) => (
                                      <p key={a.id} className="text-xs text-[#1D1D1B]">
                                        Area: <strong>{a.area}</strong> • Generated: {a.customers_generated} • Attended: {a.customers_attended} • Converted: {a.converted_customers} {a.notes ? `• ${a.notes}` : ''}
                                      </p>
                                    ))}
                                  </div>
                                )}
                                {entryCount === 0 && (
                                  <p className="text-xs text-[#8A8479] italic">No customer or activity entries linked to this duty.</p>
                                )}
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )
        ) : customers.length === 0 ? (
          <div className="p-10">
            <EmptyState title="No outdoor customer entries" description="No outdoor customer entries matched your filters." />
          </div>
        ) : (
          <>
            <div className="md:hidden divide-y divide-[#E6E1D6]">
              {customers.map((c) => (
                <div key={c.id} className="p-4 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-sm text-[#1D1D1B]">{c.customer_name}</p>
                      <p className="text-[11px] font-mono text-[#536B8A] flex items-center gap-1">
                        <Phone className="w-3 h-3" /> {c.phone || '—'}
                      </p>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#E8F4EE] text-[#15803D]">
                      {c.status}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#5E5A52]">
                    {c.date || '—'} • Staff: <strong>{c.employee_name}</strong> ({c.employee_code})
                  </p>
                  {c.notes && <p className="text-xs text-[#5E5A52]">{c.notes}</p>}
                </div>
              ))}
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-xs border-collapse">
                <thead className="bg-black text-white uppercase font-bold text-[11px]">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Staff</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Phone</th>
                    <th className="px-4 py-3">Interest</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6E1D6]">
                  {customers.map((c) => (
                    <tr key={c.id} className="hover:bg-[#FAF8F3]">
                      <td className="px-4 py-3 font-mono text-[#5E5A52]">{c.date || '—'}</td>
                      <td className="px-4 py-3">
                        <span className="font-bold text-[#1D1D1B]">{c.employee_name}</span>
                        <span className="text-[10px] font-mono text-[#536B8A] ml-1.5">{c.employee_code}</span>
                      </td>
                      <td className="px-4 py-3 font-bold text-[#1D1D1B]">{c.customer_name}</td>
                      <td className="px-4 py-3 font-mono text-[#5E5A52]">{c.phone || '—'}</td>
                      <td className="px-4 py-3 text-[#5E5A52]">{c.interested_in || '—'}</td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#E8F4EE] text-[#15803D]">
                          <CheckCircle2 className="w-3 h-3" /> {c.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-[#5E5A52] max-w-xs truncate">{c.notes || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
