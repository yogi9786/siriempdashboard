import React, { useEffect, useState } from 'react';
import {
  Trophy,
  Search,
  RefreshCw,
  IndianRupee,
  Award,
} from 'lucide-react';
import api from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { Branch } from '../../types';
import { SCHEMES } from '../../constants/schemes';
import { LoadingSpinner } from '../../components/shared/ui/LoadingSpinner';
import { EmptyState } from '../../components/shared/ui/EmptyState';

interface EmployeeSchemeSummaryRow {
  employee_id: number;
  employee_code: string;
  full_name: string;
  branch_id: number;
  branch_name: string;
  schemes_count: number;
  total_amount: number;
  scheme_points: number;
  dreams_count: number;
  ambari_count: number;
  nidhi_count: number;
}

interface SchemeEntryRow {
  id: number;
  record_date: string | null;
  employee_id: number;
  employee_name: string;
  employee_code: string;
  branch_name: string;
  customer_name: string;
  phone_number: string;
  scheme_name: string;
  scheme_amount: number;
  scheme_points: number;
  notes: string;
}

interface HrEmployeeOption {
  id: number;
  employee_code: string;
  full_name: string;
  branch_id: number;
  branch_name: string;
}

export const HrSchemesReportPage: React.FC = () => {
  const { error: toastError } = useToast();

  const [branches, setBranches] = useState<Branch[]>([]);
  const [allEmployees, setAllEmployees] = useState<HrEmployeeOption[]>([]);
  const [branchId, setBranchId] = useState<string>('all');
  const [employeeId, setEmployeeId] = useState<string>('all');
  const [schemeName, setSchemeName] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<string>('all');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [search, setSearch] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [summary, setSummary] = useState<any>(null);
  const [employees, setEmployees] = useState<EmployeeSchemeSummaryRow[]>([]);
  const [entries, setEntries] = useState<SchemeEntryRow[]>([]);

  useEffect(() => {
    api.get<Branch[]>('/api/v1/auth/branches').then((r) => setBranches(r.data || [])).catch(() => {});
    api
      .get<HrEmployeeOption[]>('/api/v1/hr/employees', { params: { status_filter: 'active' } })
      .then((r) => setAllEmployees(Array.isArray(r.data) ? r.data : []))
      .catch(() => {});
  }, []);

  const filteredEmployeeOptions =
    branchId === 'all'
      ? allEmployees
      : allEmployees.filter((emp) => emp.branch_id === parseInt(branchId, 10));

  const fetchReport = async () => {
    try {
      setIsLoading(true);
      const params: Record<string, any> = {};
      if (branchId !== 'all') params.branch_id = parseInt(branchId, 10);
      if (employeeId !== 'all') params.employee_id = parseInt(employeeId, 10);
      if (schemeName !== 'all') params.scheme_name = schemeName;
      if (dateFilter && dateFilter !== 'all' && dateFilter !== 'custom') params.date_filter = dateFilter;
      if (fromDate) params.from_date = fromDate;
      if (toDate) params.to_date = toDate;
      if (search.trim()) params.search = search.trim();

      const res = await api.get('/api/v1/hr/schemes-report', { params });
      setSummary(res.data?.summary || null);
      setEmployees(Array.isArray(res.data?.employees) ? res.data.employees : []);
      setEntries(Array.isArray(res.data?.entries) ? res.data.entries : []);
    } catch (err) {
      console.error('Failed to load HR schemes report:', err);
      toastError('Failed to fetch employee schemes report.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchReport();
  }, [branchId, employeeId, schemeName, dateFilter, fromDate, toDate, search]);

  return (
    <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-10 py-4 sm:py-6 lg:py-8 space-y-5 sm:space-y-6 pb-16">
      {/* Header */}
      <div className="bg-black text-white rounded-3xl border border-[#27272A] p-5 sm:p-6 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#1C1B18] border border-[#3A352A] text-[#F5C563] text-[11px] font-bold mb-2">
            <Trophy className="w-3.5 h-3.5" />
            <span>HR Jewellery Schemes Report</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
            Employee Schemes Report
          </h1>
          <p className="text-xs text-[#A1A1AA] mt-0.5">
            Track schemes closed by each employee, scheme points, installment amounts, and full customer enrollment details.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchReport}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#18181B] hover:bg-[#27272A] border border-[#3F3F46] text-xs font-bold text-white cursor-pointer self-start lg:self-auto"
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
            placeholder="Search employee, customer, phone..."
            className="w-full pl-9 pr-3 py-2 bg-[#FAF8F3] border border-[#E4DFD4] rounded-xl text-xs"
          />
        </div>

        <select
          value={branchId}
          onChange={(e) => {
            setBranchId(e.target.value);
            setEmployeeId('all');
          }}
          className="px-3 py-2 bg-[#FAF8F3] border border-[#E4DFD4] rounded-xl text-xs font-bold cursor-pointer"
        >
          <option value="all">All Showrooms</option>
          {branches.map((b) => (
            <option key={b.id} value={b.id.toString()}>
              {b.name} Showroom
            </option>
          ))}
        </select>

        <select
          value={employeeId}
          onChange={(e) => setEmployeeId(e.target.value)}
          className="px-3 py-2 bg-[#FAF8F3] border border-[#E4DFD4] rounded-xl text-xs font-bold cursor-pointer"
        >
          <option value="all">All Showroom Employees</option>
          {filteredEmployeeOptions.map((emp) => (
            <option key={emp.id} value={emp.id.toString()}>
              {emp.full_name} ({emp.employee_code})
            </option>
          ))}
        </select>

        <select
          value={schemeName}
          onChange={(e) => setSchemeName(e.target.value)}
          className="px-3 py-2 bg-[#FAF8F3] border border-[#E4DFD4] rounded-xl text-xs font-bold cursor-pointer"
        >
          <option value="all">All Schemes</option>
          {SCHEMES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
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
          className="px-3 py-2 bg-[#FAF8F3] border border-[#E4DFD4] rounded-xl text-xs font-bold cursor-pointer"
        >
          <option value="all">All Time</option>
          <option value="today">Today</option>
          <option value="yesterday">Yesterday</option>
          <option value="this_week">This Week</option>
          <option value="this_month">This Month</option>
          <option value="last_month">Last Month</option>
          <option value="custom">Custom Range</option>
        </select>
      </div>

      {dateFilter === 'custom' && (
        <div className="bg-white border border-[#E4DFD4] rounded-2xl p-3 flex items-center gap-2 flex-wrap">
          <span className="text-xs font-bold text-[#6B6559]">Custom Range:</span>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="px-2.5 py-1.5 bg-[#FAF8F3] border border-[#E4DFD4] rounded-xl text-xs"
          />
          <span className="text-xs text-[#8A8479]">to</span>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="px-2.5 py-1.5 bg-[#FAF8F3] border border-[#E4DFD4] rounded-xl text-xs"
          />
        </div>
      )}

      {/* KPI Cards */}
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <div className="bg-white rounded-2xl border border-[#E4DFD4] p-4 shadow-xs">
            <span className="text-[10px] font-bold uppercase text-[#8A8479] flex items-center gap-1">
              <Award className="w-3.5 h-3.5 text-[#D97706]" />
              Schemes Closed
            </span>
            <p className="text-2xl font-extrabold text-[#1D1D1B] mt-1">{summary.total_schemes_closed ?? 0}</p>
          </div>
          <div className="bg-white rounded-2xl border border-[#E4DFD4] p-4 shadow-xs">
            <span className="text-[10px] font-bold uppercase text-[#8A8479]">Golden Dreams</span>
            <p className="text-2xl font-extrabold text-[#B45309] mt-1">{summary.dreams_count ?? 0}</p>
          </div>
          <div className="bg-white rounded-2xl border border-[#E4DFD4] p-4 shadow-xs">
            <span className="text-[10px] font-bold uppercase text-[#8A8479]">Golden Ambari</span>
            <p className="text-2xl font-extrabold text-[#7E22CE] mt-1">{summary.ambari_count ?? 0}</p>
          </div>
          <div className="bg-white rounded-2xl border border-[#E4DFD4] p-4 shadow-xs">
            <span className="text-[10px] font-bold uppercase text-[#8A8479]">Golden Nidhi</span>
            <p className="text-2xl font-extrabold text-[#2563EB] mt-1">{summary.nidhi_count ?? 0}</p>
          </div>
          <div className="bg-white rounded-2xl border border-[#E4DFD4] p-4 shadow-xs">
            <span className="text-[10px] font-bold uppercase text-[#8A8479] flex items-center gap-1">
              <IndianRupee className="w-3.5 h-3.5 text-[#15803D]" />
              Total Scheme Value
            </span>
            <p className="text-xl font-extrabold font-mono text-[#15803D] mt-1">
              ₹{Number(summary.total_scheme_amount || 0).toLocaleString('en-IN')}
            </p>
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="bg-white rounded-3xl border border-[#E4DFD4] p-10">
          <LoadingSpinner message="Loading employee schemes report..." />
        </div>
      ) : (
        <>
          {/* Employee-wise Summary Table */}
          <div className="bg-white rounded-3xl border border-[#E4DFD4] overflow-hidden shadow-xs">
            <div className="px-5 py-3.5 border-b border-[#E4DFD4] bg-[#FAF8F3] font-extrabold text-xs text-[#1D1D1B]">
              Employee Schemes Breakdown ({employees.length})
            </div>
            {employees.length === 0 ? (
              <div className="p-8">
                <EmptyState title="No employee scheme data" description="No records matched your filter." />
              </div>
            ) : (
              <>
                <div className="md:hidden divide-y divide-[#E6E1D6]">
                  {employees.map((emp) => (
                    <div key={emp.employee_id} className="p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-bold text-sm text-[#1D1D1B] truncate">{emp.full_name}</p>
                          <p className="text-[11px] font-mono text-[#536B8A]">
                            {emp.employee_code} • {emp.branch_name}
                          </p>
                        </div>
                        <span className="font-mono font-extrabold text-sm text-[#15803D] shrink-0">
                          ₹{Number(emp.total_amount || 0).toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div className="grid grid-cols-5 gap-1.5 text-center bg-[#FAF8F3] rounded-xl p-2 border border-[#ECE7DC]">
                        <div>
                          <p className="text-[9px] font-bold uppercase text-[#8A8479]">Closed</p>
                          <p className="text-xs font-extrabold text-[#1D1D1B]">{emp.schemes_count}</p>
                        </div>
                        <div>
                          <p className="text-[9px] font-bold uppercase text-[#8A8479]">Dreams</p>
                          <p className="text-xs font-extrabold text-[#B45309]">{emp.dreams_count}</p>
                        </div>
                        <div>
                          <p className="text-[9px] font-bold uppercase text-[#8A8479]">Ambari</p>
                          <p className="text-xs font-extrabold text-[#7E22CE]">{emp.ambari_count}</p>
                        </div>
                        <div>
                          <p className="text-[9px] font-bold uppercase text-[#8A8479]">Nidhi</p>
                          <p className="text-xs font-extrabold text-[#2563EB]">{emp.nidhi_count}</p>
                        </div>
                        <div>
                          <p className="text-[9px] font-bold uppercase text-[#8A8479]">Pts</p>
                          <p className="text-xs font-extrabold text-[#15803D]">+{emp.scheme_points}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full min-w-[780px] text-left text-xs border-collapse">
                  <thead className="bg-black text-white uppercase font-bold text-[11px]">
                    <tr>
                      <th className="px-4 py-3">Employee</th>
                      <th className="px-4 py-3">Showroom</th>
                      <th className="px-4 py-3 text-center">Closed</th>
                      <th className="px-4 py-3 text-center">Dreams</th>
                      <th className="px-4 py-3 text-center">Ambari</th>
                      <th className="px-4 py-3 text-center">Nidhi</th>
                      <th className="px-4 py-3 text-center">Points</th>
                      <th className="px-4 py-3 text-right">Total Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6E1D6]">
                    {employees.map((emp) => (
                      <tr key={emp.employee_id} className="hover:bg-[#FAF8F3]">
                        <td className="px-4 py-3">
                          <p className="font-bold text-[#1D1D1B]">{emp.full_name}</p>
                          <p className="text-[10px] font-mono text-[#536B8A]">{emp.employee_code}</p>
                        </td>
                        <td className="px-4 py-3 text-[#5E5A52] font-semibold">{emp.branch_name}</td>
                        <td className="px-4 py-3 text-center font-extrabold text-[#1D1D1B]">{emp.schemes_count}</td>
                        <td className="px-4 py-3 text-center font-bold text-[#B45309]">{emp.dreams_count}</td>
                        <td className="px-4 py-3 text-center font-bold text-[#7E22CE]">{emp.ambari_count}</td>
                        <td className="px-4 py-3 text-center font-bold text-[#2563EB]">{emp.nidhi_count}</td>
                        <td className="px-4 py-3 text-center font-extrabold text-[#15803D]">+{emp.scheme_points}</td>
                        <td className="px-4 py-3 text-right font-mono font-extrabold text-[#15803D]">
                          ₹{Number(emp.total_amount || 0).toLocaleString('en-IN')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              </>
            )}
          </div>

          {/* Detailed Scheme Entries */}
          <div className="bg-white rounded-3xl border border-[#E4DFD4] overflow-hidden shadow-xs">
            <div className="px-5 py-3.5 border-b border-[#E4DFD4] bg-[#FAF8F3] font-extrabold text-xs text-[#1D1D1B]">
              All Scheme Enrollments ({entries.length})
            </div>
            {entries.length === 0 ? (
              <div className="p-8">
                <EmptyState title="No scheme entries" description="No scheme enrollments found for the selected filters." />
              </div>
            ) : (
              <>
                <div className="md:hidden divide-y divide-[#E6E1D6]">
                  {entries.map((en) => (
                    <div key={en.id} className="p-4 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-bold text-sm text-[#1D1D1B] truncate">{en.customer_name}</p>
                          {en.phone_number && <p className="text-[11px] font-mono text-[#6B6559]">{en.phone_number}</p>}
                        </div>
                        <span className="font-mono font-extrabold text-sm text-[#15803D] shrink-0">
                          ₹{Number(en.scheme_amount || 0).toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#5E5A52]">
                        <span className="font-mono">{en.record_date || '—'}</span>
                        <span>• {en.employee_name} ({en.employee_code})</span>
                        <span>• {en.branch_name}</span>
                      </div>
                      <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A]">
                        {en.scheme_name}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full min-w-[820px] text-left text-xs border-collapse">
                  <thead className="bg-black text-white uppercase font-bold text-[11px]">
                    <tr>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Employee</th>
                      <th className="px-4 py-3">Showroom</th>
                      <th className="px-4 py-3">Customer</th>
                      <th className="px-4 py-3">Scheme</th>
                      <th className="px-4 py-3 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6E1D6]">
                    {entries.map((en) => (
                      <tr key={en.id} className="hover:bg-[#FAF8F3]">
                        <td className="px-4 py-3 font-mono text-[11px] text-[#5E5A52]">{en.record_date || '—'}</td>
                        <td className="px-4 py-3">
                          <span className="font-bold text-[#1D1D1B]">{en.employee_name}</span>
                          <span className="text-[10px] font-mono text-[#536B8A] ml-1.5">{en.employee_code}</span>
                        </td>
                        <td className="px-4 py-3 text-[#5E5A52]">{en.branch_name}</td>
                        <td className="px-4 py-3">
                          <p className="font-bold text-[#1D1D1B]">{en.customer_name}</p>
                          {en.phone_number && <p className="text-[10px] font-mono text-[#6B6559]">{en.phone_number}</p>}
                        </td>
                        <td className="px-4 py-3">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A]">
                            {en.scheme_name}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-extrabold text-[#15803D]">
                          ₹{Number(en.scheme_amount || 0).toLocaleString('en-IN')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
};
