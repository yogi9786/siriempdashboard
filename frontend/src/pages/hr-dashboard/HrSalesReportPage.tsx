import React, { useEffect, useState } from 'react';
import {
  TrendingUp,
  Search,
  RefreshCw,
  IndianRupee,
  CheckCircle2,
  Clock,
  ArrowUpDown,
  Users,
  ChevronDown,
  ChevronRight,
  GitBranch,
} from 'lucide-react';
import api from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { Branch } from '../../types';
import { LoadingSpinner } from '../../components/shared/ui/LoadingSpinner';
import { EmptyState } from '../../components/shared/ui/EmptyState';

interface SaleItemDetail {
  activity_id: number;
  activity_date: string | null;
  customer_name: string;
  phone_number: string;
  status: string;
  product_id: string;
  product_value: number;
  referred_to_other_counter: boolean;
  referred_counter_note: string;
  approval_status: string;
}

interface EmployeeSalesRow {
  employee_id: number;
  employee_code: string;
  full_name: string;
  designation: string;
  branch_id: number;
  branch_name: string;
  sold_count: number;
  advance_paid_count: number;
  exchange_count: number;
  total_sales_value: number;
  referred_to_other_sections_count: number;
  reference_referrals_count: number;
  sales_items: SaleItemDetail[];
}

interface HrEmployeeOption {
  id: number;
  employee_code: string;
  full_name: string;
  branch_id: number;
  branch_name: string;
}

export const HrSalesReportPage: React.FC = () => {
  const { error: toastError } = useToast();

  const [branches, setBranches] = useState<Branch[]>([]);
  const [allEmployees, setAllEmployees] = useState<HrEmployeeOption[]>([]);
  const [branchId, setBranchId] = useState<string>('all');
  const [employeeId, setEmployeeId] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<string>('all');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [search, setSearch] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [summary, setSummary] = useState<any>(null);
  const [employees, setEmployees] = useState<EmployeeSalesRow[]>([]);
  const [expandedEmpId, setExpandedEmpId] = useState<number | null>(null);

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
      if (dateFilter && dateFilter !== 'all' && dateFilter !== 'custom') params.date_filter = dateFilter;
      if (fromDate) params.from_date = fromDate;
      if (toDate) params.to_date = toDate;
      if (search.trim()) params.search = search.trim();

      const res = await api.get('/api/v1/hr/sales-report', { params });
      setSummary(res.data?.summary || null);
      setEmployees(Array.isArray(res.data?.employees) ? res.data.employees : []);
    } catch (err) {
      console.error('Failed to load HR sales report:', err);
      toastError('Failed to fetch employee sales report.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchReport();
  }, [branchId, employeeId, dateFilter, fromDate, toDate, search]);

  return (
    <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-10 py-4 sm:py-6 lg:py-8 space-y-5 sm:space-y-6 pb-16">
      {/* Header */}
      <div className="bg-black text-white rounded-3xl border border-[#27272A] p-5 sm:p-6 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#1C1B18] border border-[#3A352A] text-[#F5C563] text-[11px] font-bold mb-2">
            <TrendingUp className="w-3.5 h-3.5" />
            <span>HR Sales &amp; Referral Analytics</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
            Employee Sales Report
          </h1>
          <p className="text-xs text-[#A1A1AA] mt-0.5">
            Track each employee&apos;s Sold closures, Advance Paid bookings, Exchanges, Sales Value, and Referred to Other Sections count.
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
      <div className="bg-white border border-[#E4DFD4] rounded-2xl p-4 shadow-xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-center">
          <div className="relative">
            <Search className="w-4 h-4 text-[#8A8479] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search employee name or code..."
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
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#F0ECE1]">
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
      </div>

      {/* KPI Cards */}
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <div className="bg-white rounded-2xl border border-[#E4DFD4] p-4 shadow-xs">
            <span className="text-[10px] font-bold uppercase text-[#8A8479] flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#21845F]" />
              Total Sold
            </span>
            <p className="text-2xl font-extrabold text-[#21845F] mt-1">{summary.total_sold ?? 0}</p>
          </div>

          <div className="bg-white rounded-2xl border border-[#E4DFD4] p-4 shadow-xs">
            <span className="text-[10px] font-bold uppercase text-[#8A8479] flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-[#B45309]" />
              Advance Paid
            </span>
            <p className="text-2xl font-extrabold text-[#B45309] mt-1">{summary.total_advance_paid ?? 0}</p>
          </div>

          <div className="bg-white rounded-2xl border border-[#E4DFD4] p-4 shadow-xs">
            <span className="text-[10px] font-bold uppercase text-[#8A8479] flex items-center gap-1">
              <ArrowUpDown className="w-3.5 h-3.5 text-[#2563EB]" />
              Exchanges
            </span>
            <p className="text-2xl font-extrabold text-[#2563EB] mt-1">{summary.total_exchange ?? 0}</p>
          </div>

          <div className="bg-white rounded-2xl border border-[#E4DFD4] p-4 shadow-xs">
            <span className="text-[10px] font-bold uppercase text-[#8A8479] flex items-center gap-1">
              <GitBranch className="w-3.5 h-3.5 text-[#7E22CE]" />
              Referred to Other Sections
            </span>
            <p className="text-2xl font-extrabold text-[#7E22CE] mt-1">
              {summary.total_referred_to_other_sections ?? 0}
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-[#E4DFD4] p-4 shadow-xs">
            <span className="text-[10px] font-bold uppercase text-[#8A8479] flex items-center gap-1">
              <IndianRupee className="w-3.5 h-3.5 text-[#15803D]" />
              Total Sales Value
            </span>
            <p className="text-xl font-extrabold font-mono text-[#15803D] mt-1">
              ₹{Number(summary.total_sales_value || 0).toLocaleString('en-IN')}
            </p>
          </div>
        </div>
      )}

      {/* Employee Sales Table */}
      <div className="bg-white rounded-3xl border border-[#E4DFD4] overflow-hidden shadow-xs">
        {isLoading ? (
          <div className="p-10">
            <LoadingSpinner message="Loading employee sales report..." />
          </div>
        ) : employees.length === 0 ? (
          <div className="p-10">
            <EmptyState title="No sales data found" description="No employees matched the selected filters." />
          </div>
        ) : (
          <>
            {/* Mobile / Tablet Card View */}
            <div className="md:hidden divide-y divide-[#E6E1D6]">
              {employees.map((emp) => {
                const isExpanded = expandedEmpId === emp.employee_id;
                return (
                  <div key={emp.employee_id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold text-sm text-[#1D1D1B] truncate">{emp.full_name}</p>
                        <p className="text-[11px] font-mono text-[#536B8A]">
                          {emp.employee_code} • {emp.branch_name}
                        </p>
                      </div>
                      <span className="font-mono font-extrabold text-sm text-[#15803D] shrink-0">
                        ₹{Number(emp.total_sales_value || 0).toLocaleString('en-IN')}
                      </span>
                    </div>

                    <div className="grid grid-cols-4 gap-2 text-center bg-[#FAF8F3] rounded-xl p-2 border border-[#ECE7DC]">
                      <div>
                        <p className="text-[9px] font-bold uppercase text-[#8A8479]">Sold</p>
                        <p className="text-xs font-extrabold text-[#21845F]">{emp.sold_count}</p>
                      </div>
                      <div>
                        <p className="text-[9px] font-bold uppercase text-[#8A8479]">Advance</p>
                        <p className="text-xs font-extrabold text-[#B45309]">{emp.advance_paid_count}</p>
                      </div>
                      <div>
                        <p className="text-[9px] font-bold uppercase text-[#8A8479]">Exch.</p>
                        <p className="text-xs font-extrabold text-[#2563EB]">{emp.exchange_count}</p>
                      </div>
                      <div>
                        <p className="text-[9px] font-bold uppercase text-[#8A8479]">Referred</p>
                        <p className="text-xs font-extrabold text-[#7E22CE]">{emp.referred_to_other_sections_count}</p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setExpandedEmpId(isExpanded ? null : emp.employee_id)}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#FAF8F3] hover:bg-[#EFEBE1] border border-[#E4DFD4] text-xs font-bold cursor-pointer"
                    >
                      {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                      <span>{isExpanded ? 'Hide' : 'View'} Sales Details ({emp.sales_items.length})</span>
                    </button>

                    {isExpanded && (
                      <div className="space-y-2 pt-1">
                        {emp.sales_items.length === 0 ? (
                          <p className="text-xs text-[#8A8479] italic">No sales or referrals logged for this period.</p>
                        ) : (
                          emp.sales_items.map((it, idx) => (
                            <div
                              key={`${it.activity_id}-${idx}`}
                              className="p-3 rounded-xl bg-[#FAF8F3] border border-[#E4DFD4] text-xs space-y-1"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-[#1D1D1B]">{it.customer_name}</span>
                                <span className="font-mono font-bold text-[#15803D]">
                                  ₹{Number(it.product_value || 0).toLocaleString('en-IN')}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#5E5A52]">
                                <span className="font-mono">{it.activity_date || '—'}</span>
                                <span>• {it.status}</span>
                                {it.product_id && <span className="font-mono text-[#536B8A]">• Tag: {it.product_id}</span>}
                              </div>
                              {it.referred_to_other_counter && (
                                <p className="text-[11px] text-[#7E22CE] font-bold">
                                  Referred Section{it.referred_counter_note ? `: ${it.referred_counter_note}` : ''}
                                </p>
                              )}
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Desktop Table View */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[880px] text-left text-xs border-collapse">
              <thead className="bg-black text-white uppercase font-bold text-[11px]">
                <tr>
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-4 py-3">Showroom</th>
                  <th className="px-4 py-3 text-center">Sold</th>
                  <th className="px-4 py-3 text-center">Advance Paid</th>
                  <th className="px-4 py-3 text-center">Exchange</th>
                  <th className="px-4 py-3 text-center">Referred to Other Sections</th>
                  <th className="px-4 py-3 text-right">Total Sales Value</th>
                  <th className="px-4 py-3 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E1D6]">
                {employees.map((emp) => {
                  const isExpanded = expandedEmpId === emp.employee_id;
                  return (
                    <React.Fragment key={emp.employee_id}>
                      <tr className="hover:bg-[#FAF8F3]">
                        <td className="px-4 py-3">
                          <p className="font-bold text-[#1D1D1B]">{emp.full_name}</p>
                          <p className="text-[10px] font-mono text-[#536B8A]">{emp.employee_code}</p>
                        </td>
                        <td className="px-4 py-3 text-[#5E5A52] font-semibold">{emp.branch_name}</td>
                        <td className="px-4 py-3 text-center font-bold text-[#21845F]">{emp.sold_count}</td>
                        <td className="px-4 py-3 text-center font-bold text-[#B45309]">{emp.advance_paid_count}</td>
                        <td className="px-4 py-3 text-center font-bold text-[#2563EB]">{emp.exchange_count}</td>
                        <td className="px-4 py-3 text-center">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#F3E8FF] text-[#7E22CE] border border-[#D8B4FE] font-bold">
                            {emp.referred_to_other_sections_count}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-extrabold text-[#15803D]">
                          ₹{Number(emp.total_sales_value || 0).toLocaleString('en-IN')}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => setExpandedEmpId(isExpanded ? null : emp.employee_id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FAF8F3] hover:bg-[#EFEBE1] border border-[#E4DFD4] text-[11px] font-bold cursor-pointer"
                          >
                            {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                            <span>Sales ({emp.sales_items.length})</span>
                          </button>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr>
                          <td colSpan={8} className="bg-[#FAF8F3] px-6 py-4">
                            {emp.sales_items.length === 0 ? (
                              <p className="text-xs text-[#8A8479] italic">No sales or referrals logged for this period.</p>
                            ) : (
                              <div className="overflow-x-auto rounded-xl border border-[#E4DFD4] bg-white">
                                <table className="w-full text-left text-[11px]">
                                  <thead className="bg-[#F4F1EA] text-[#5E5A52] uppercase font-bold">
                                    <tr>
                                      <th className="px-3 py-2">Date</th>
                                      <th className="px-3 py-2">Customer</th>
                                      <th className="px-3 py-2">Status</th>
                                      <th className="px-3 py-2">Product ID</th>
                                      <th className="px-3 py-2">Referred Section</th>
                                      <th className="px-3 py-2 text-right">Value (₹)</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-[#F0ECE1]">
                                    {emp.sales_items.map((it, idx) => (
                                      <tr key={`${it.activity_id}-${idx}`}>
                                        <td className="px-3 py-2 font-mono text-[#5E5A52]">{it.activity_date || '—'}</td>
                                        <td className="px-3 py-2 font-bold text-[#1D1D1B]">
                                          {it.customer_name}
                                          {it.phone_number ? <span className="text-[#8A8479] font-mono ml-1.5">({it.phone_number})</span> : null}
                                        </td>
                                        <td className="px-3 py-2 font-semibold">{it.status}</td>
                                        <td className="px-3 py-2 font-mono text-[#536B8A]">{it.product_id || '—'}</td>
                                        <td className="px-3 py-2">
                                          {it.referred_to_other_counter ? (
                                            <span className="text-[#7E22CE] font-bold">
                                              Yes{it.referred_counter_note ? ` (${it.referred_counter_note})` : ''}
                                            </span>
                                          ) : (
                                            '—'
                                          )}
                                        </td>
                                        <td className="px-3 py-2 text-right font-mono font-bold text-[#15803D]">
                                          ₹{Number(it.product_value || 0).toLocaleString('en-IN')}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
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
        )}
      </div>
    </div>
  );
};
