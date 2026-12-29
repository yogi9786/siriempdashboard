import React, { useEffect, useMemo, useState } from 'react';
import {
  IndianRupee,
  TrendingUp,
  Building2,
  CheckCircle2,
  Clock,
  RefreshCw,
  Calendar,
  Award,
  ArrowUpRight,
} from 'lucide-react';
import api from '../../../api/client';
import { useAdminBranch } from '../../../context/AdminBranchContext';
import { useToast } from '../../../context/ToastContext';
import { LoadingSpinner } from '../../../components/shared/ui/LoadingSpinner';
import { EmptyState } from '../../../components/shared/ui/EmptyState';

export const AdminRevenuePage: React.FC = () => {
  const { branches, selectedBranchId } = useAdminBranch();
  const { error: toastError } = useToast();

  const [customers, setCustomers] = useState<any[]>([]);
  const [overview, setOverview] = useState<any>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [branchFilter, setBranchFilter] = useState<string>(selectedBranchId?.toString() || 'all');
  const [dateFilter, setDateFilter] = useState<string>('all');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');

  useEffect(() => {
    if (selectedBranchId !== null && selectedBranchId !== undefined) {
      setBranchFilter(selectedBranchId.toString());
    } else {
      setBranchFilter('all');
    }
  }, [selectedBranchId]);

  const fetchRevenueData = async () => {
    try {
      setIsLoading(true);
      const params: Record<string, any> = {};
      if (branchFilter !== 'all') params.branch_id = parseInt(branchFilter, 10);
      if (dateFilter && dateFilter !== 'all' && dateFilter !== 'custom') params.date_filter = dateFilter;
      if (fromDate) params.from_date = fromDate;
      if (toDate) params.to_date = toDate;

      const [custRes, ovRes] = await Promise.all([
        api.get<any[]>('/api/v1/admin/customers', { params }),
        api.get('/api/v1/admin/dashboard/overview', {
          params: branchFilter !== 'all' ? { branch_id: parseInt(branchFilter, 10) } : {},
        }),
      ]);
      setCustomers(Array.isArray(custRes.data) ? custRes.data : []);
      setOverview(ovRes.data || null);
    } catch (err) {
      console.error('Failed to load revenue analytics:', err);
      toastError('Failed to fetch revenue analytics.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchRevenueData();
  }, [branchFilter, dateFilter, fromDate, toDate]);

  const metrics = useMemo(() => {
    let soldRevenue = 0;
    let soldCount = 0;
    let advanceRevenue = 0;
    let advanceCount = 0;
    let exchangeRevenue = 0;
    let exchangeCount = 0;
    let schemeRevenue = 0;
    let schemeCount = 0;

    const byBranch: Record<
      string,
      { branchName: string; sold: number; advance: number; exchange: number; total: number; count: number }
    > = {};

    const valuedTransactions: any[] = [];

    for (const c of customers) {
      const topVal = Number(c.product_value || 0);
      const topSchemeAmt = Number(c.scheme_amount || c.total_scheme_value || 0);
      const branchName = c.branch_name || `Branch #${c.branch_id || 1}`;

      if (!byBranch[branchName]) {
        byBranch[branchName] = { branchName, sold: 0, advance: 0, exchange: 0, total: 0, count: 0 };
      }

      let parsedItems: any[] = [];
      if (c.breakdown) {
        try {
          const parsed = JSON.parse(c.breakdown);
          if (Array.isArray(parsed)) parsedItems = parsed;
        } catch {
          // ignore non-JSON breakdown
        }
      }

      let rowTotalVal = 0;
      let rowSchemeAmt = topSchemeAmt;

      if (parsedItems.length > 0) {
        let itemSum = 0;
        let itemSchemeSum = 0;
        for (const item of parsedItems) {
          const itemSt = String(item?.status || c.status || '').trim().toLowerCase();
          const itemVal = Number(item?.product_value || 0);
          const itemSch = Number(item?.total_amount || item?.scheme_amount || 0);
          itemSum += itemVal;
          itemSchemeSum += itemSch;

          if (itemSt === 'sold' || itemSt === 'closed') {
            soldRevenue += itemVal;
            soldCount += 1;
            byBranch[branchName].sold += itemVal;
            byBranch[branchName].total += itemVal;
            byBranch[branchName].count += 1;
          } else if (itemSt === 'advance paid' || itemSt === 'advance booking') {
            advanceRevenue += itemVal;
            advanceCount += 1;
            byBranch[branchName].advance += itemVal;
            byBranch[branchName].total += itemVal;
            byBranch[branchName].count += 1;
          } else if (itemSt === 'exchange') {
            exchangeRevenue += itemVal;
            exchangeCount += 1;
            byBranch[branchName].exchange += itemVal;
            byBranch[branchName].total += itemVal;
            byBranch[branchName].count += 1;
          }
        }
        rowTotalVal = itemSum || topVal;
        if (topVal > 0 && itemSum === 0) {
          const st = String(c.status || '').trim().toLowerCase();
          if (st === 'sold' || st === 'closed') {
            soldRevenue += topVal;
            byBranch[branchName].sold += topVal;
            byBranch[branchName].total += topVal;
          } else if (st === 'advance paid' || st === 'advance booking') {
            advanceRevenue += topVal;
            byBranch[branchName].advance += topVal;
            byBranch[branchName].total += topVal;
          } else if (st === 'exchange') {
            exchangeRevenue += topVal;
            byBranch[branchName].exchange += topVal;
            byBranch[branchName].total += topVal;
          }
        }
        if (rowSchemeAmt === 0 && itemSchemeSum > 0) {
          rowSchemeAmt = itemSchemeSum;
        }
      } else {
        rowTotalVal = topVal;
        const st = String(c.status || '').trim().toLowerCase();
        if (st === 'sold' || st === 'closed') {
          soldRevenue += topVal;
          soldCount += 1;
          byBranch[branchName].sold += topVal;
          byBranch[branchName].total += topVal;
          byBranch[branchName].count += 1;
        } else if (st === 'advance paid' || st === 'advance booking') {
          advanceRevenue += topVal;
          advanceCount += 1;
          byBranch[branchName].advance += topVal;
          byBranch[branchName].total += topVal;
          byBranch[branchName].count += 1;
        } else if (st === 'exchange') {
          exchangeRevenue += topVal;
          exchangeCount += 1;
          byBranch[branchName].exchange += topVal;
          byBranch[branchName].total += topVal;
          byBranch[branchName].count += 1;
        }
      }

      if (rowSchemeAmt > 0) {
        schemeRevenue += rowSchemeAmt;
        schemeCount += 1;
      }

      if (rowTotalVal > 0 || rowSchemeAmt > 0) {
        valuedTransactions.push({
          ...c,
          product_value: rowTotalVal,
          scheme_amount: rowSchemeAmt,
        });
      }
    }

    const totalRevenue = soldRevenue + advanceRevenue + exchangeRevenue;
    const paidDeals = soldCount + advanceCount + exchangeCount;
    const avgTicket = paidDeals > 0 ? Math.round(totalRevenue / paidDeals) : 0;

    const branchRows = Object.values(byBranch).sort((a, b) => b.total - a.total);
    const topTransactions = valuedTransactions
      .sort((a, b) => Number(b.product_value || b.scheme_amount || 0) - Number(a.product_value || a.scheme_amount || 0))
      .slice(0, 25);

    return {
      totalRevenue,
      soldRevenue,
      soldCount,
      advanceRevenue,
      advanceCount,
      exchangeRevenue,
      exchangeCount,
      schemeRevenue,
      schemeCount,
      avgTicket,
      branchRows,
      topTransactions,
    };
  }, [customers]);

  return (
    <div className="space-y-6 pb-16">
      {/* Header */}
      <div className="bg-black text-white rounded-3xl border border-[#27272A] p-5 sm:p-6 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#1C1B18] border border-[#3A352A] text-[#F5C563] text-[11px] font-bold mb-2">
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Enterprise Revenue Analytics</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
            Showroom Revenue &amp; Sales Breakdown
          </h1>
          <p className="text-xs text-[#A1A1AA] mt-0.5">
            Track Sold closures, Advance Paid bookings, Exchange values, and Savings Scheme collections across branches.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={branchFilter}
            onChange={(e) => setBranchFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-[#18181B] border border-[#3F3F46] text-xs font-bold text-white cursor-pointer"
          >
            <option value="all">All Branches</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id.toString()}>
                {b.name} Showroom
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
            className="px-3 py-2 rounded-xl bg-[#18181B] border border-[#3F3F46] text-xs font-bold text-white cursor-pointer"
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
                className="px-2.5 py-1.5 rounded-xl bg-[#18181B] border border-[#3F3F46] text-xs text-white"
              />
              <span className="text-xs text-[#A1A1AA]">to</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="px-2.5 py-1.5 rounded-xl bg-[#18181B] border border-[#3F3F46] text-xs text-white"
              />
            </div>
          )}

          <button
            type="button"
            onClick={fetchRevenueData}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#18181B] hover:bg-[#27272A] border border-[#3F3F46] text-xs font-bold text-white cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {isLoading ? (
        <LoadingSpinner message="Calculating revenue metrics..." />
      ) : (
        <>
          {/* KPI Grid (Responsive across Mobile, Tablet, Laptop, Full-Screen) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-[#E4DFD4] p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#6B665D]">
                  Total Gross Value
                </span>
                <div className="w-8 h-8 rounded-xl bg-[#E8F4EE] text-[#15803D] flex items-center justify-center">
                  <IndianRupee className="w-4 h-4" />
                </div>
              </div>
              <p className="text-2xl font-extrabold text-[#1D1D1B] font-mono mt-2">
                ₹{metrics.totalRevenue.toLocaleString('en-IN')}
              </p>
              <p className="text-[11px] text-[#6B665D] mt-1">
                Avg Ticket: <span className="font-bold text-[#1D1D1B]">₹{metrics.avgTicket.toLocaleString('en-IN')}</span>
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-[#E4DFD4] p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#6B665D]">
                  Sold Closures
                </span>
                <div className="w-8 h-8 rounded-xl bg-[#DCFCE7] text-[#166534] flex items-center justify-center">
                  <CheckCircle2 className="w-4 h-4" />
                </div>
              </div>
              <p className="text-2xl font-extrabold text-[#15803D] font-mono mt-2">
                ₹{metrics.soldRevenue.toLocaleString('en-IN')}
              </p>
              <p className="text-[11px] text-[#6B665D] mt-1">
                {metrics.soldCount} Sold transactions
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-[#E4DFD4] p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#6B665D]">
                  Advance Paid
                </span>
                <div className="w-8 h-8 rounded-xl bg-[#FEF3C7] text-[#B45309] flex items-center justify-center">
                  <Clock className="w-4 h-4" />
                </div>
              </div>
              <p className="text-2xl font-extrabold text-[#B45309] font-mono mt-2">
                ₹{metrics.advanceRevenue.toLocaleString('en-IN')}
              </p>
              <p className="text-[11px] text-[#6B665D] mt-1">
                {metrics.advanceCount} Active advance bookings
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-[#E4DFD4] p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#6B665D]">
                  Schemes &amp; Exchange
                </span>
                <div className="w-8 h-8 rounded-xl bg-[#F3E8FF] text-[#7E22CE] flex items-center justify-center">
                  <Award className="w-4 h-4" />
                </div>
              </div>
              <p className="text-2xl font-extrabold text-[#7E22CE] font-mono mt-2">
                ₹{(metrics.schemeRevenue + metrics.exchangeRevenue).toLocaleString('en-IN')}
              </p>
              <p className="text-[11px] text-[#6B665D] mt-1">
                {metrics.schemeCount} Schemes • {metrics.exchangeCount} Exchanges
              </p>
            </div>
          </div>

          {/* Branch Breakdown */}
          <div className="bg-white rounded-3xl border border-[#E4DFD4] p-5 sm:p-6 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-[#7E22CE]" />
                <h2 className="text-sm sm:text-base font-extrabold text-[#1D1D1B]">
                  Branch Revenue Breakdown
                </h2>
              </div>
              {overview?.total_customers !== undefined && (
                <span className="text-xs font-semibold text-[#6B665D]">
                  Total Enterprise Logs: {overview.total_customers}
                </span>
              )}
            </div>

            {metrics.branchRows.length === 0 ? (
              <EmptyState title="No revenue data" description="No transactions found for the selected filter." />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {metrics.branchRows.map((b) => (
                  <div
                    key={b.branchName}
                    className="p-4 rounded-2xl bg-[#FAF8F3] border border-[#E4DFD4] space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-[#1D1D1B] truncate">
                        {b.branchName}
                      </span>
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-white border border-[#E4DFD4] text-[#536B8A]">
                        {b.count} Deals
                      </span>
                    </div>
                    <p className="text-lg font-extrabold font-mono text-[#15803D]">
                      ₹{b.total.toLocaleString('en-IN')}
                    </p>
                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#E4DFD4] text-[11px]">
                      <div>
                        <span className="text-[#8A8479] block">Sold</span>
                        <span className="font-bold font-mono text-[#1D1D1B]">
                          ₹{b.sold.toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div>
                        <span className="text-[#8A8479] block">Advance</span>
                        <span className="font-bold font-mono text-[#B45309]">
                          ₹{b.advance.toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div>
                        <span className="text-[#8A8479] block">Exchange</span>
                        <span className="font-bold font-mono text-[#7E22CE]">
                          ₹{b.exchange.toLocaleString('en-IN')}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* High-Value Transactions (Responsive Cards on Mobile/Tablet, Table on Desktop) */}
          <div className="bg-white rounded-3xl border border-[#E4DFD4] p-5 sm:p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm sm:text-base font-extrabold text-[#1D1D1B] flex items-center gap-2">
                <ArrowUpRight className="w-4 h-4 text-[#15803D]" />
                <span>Top Valued Customer Transactions</span>
              </h2>
              <span className="text-xs text-[#6B665D] font-semibold">
                Showing {metrics.topTransactions.length}
              </span>
            </div>

            {metrics.topTransactions.length === 0 ? (
              <EmptyState title="No valued transactions" description="No product or scheme values recorded yet." />
            ) : (
              <>
                {/* Mobile / Tablet Cards */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:hidden gap-3">
                  {metrics.topTransactions.map((c) => (
                    <div
                      key={c.id}
                      className="p-3.5 rounded-2xl bg-[#FAF8F3] border border-[#E4DFD4] space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-extrabold text-[#1D1D1B] truncate">
                          {c.customer_name || 'Customer'}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white border border-[#E4DFD4]">
                          {c.status || 'Log'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-[#6B665D]">
                        <span>{c.branch_name || 'Showroom'}</span>
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          {c.activity_date || '—'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between pt-1.5 border-t border-[#E4DFD4]">
                        <span className="text-[11px] text-[#536B8A] truncate">
                          {c.employee_name || 'Staff'}
                        </span>
                        <span className="font-mono font-extrabold text-[#15803D]">
                          ₹{Number(c.product_value || c.scheme_amount || 0).toLocaleString('en-IN')}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Laptop / Full-Screen Table */}
                <div className="hidden lg:block overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-black text-white uppercase font-bold text-[11px]">
                      <tr>
                        <th className="px-4 py-3">Date</th>
                        <th className="px-4 py-3">Customer</th>
                        <th className="px-4 py-3">Branch</th>
                        <th className="px-4 py-3">Attended By</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Product / Scheme</th>
                        <th className="px-4 py-3 text-right">Value (₹)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E6E1D6]">
                      {metrics.topTransactions.map((c) => (
                        <tr key={c.id} className="hover:bg-[#FAF8F3]">
                          <td className="px-4 py-3 font-mono text-[11px] text-[#5E5A52] whitespace-nowrap">
                            {c.activity_date || '—'}
                          </td>
                          <td className="px-4 py-3 font-bold text-[#1D1D1B]">
                            {c.customer_name || 'Customer'}
                          </td>
                          <td className="px-4 py-3 text-[#536B8A]">{c.branch_name || 'Showroom'}</td>
                          <td className="px-4 py-3 text-[#1D1D1B]">{c.employee_name || 'Staff'}</td>
                          <td className="px-4 py-3">
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#FAF8F3] border border-[#E4DFD4]">
                              {c.status || 'Log'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-[#5E5A52]">
                            {c.product_id || c.scheme_name || '—'}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-extrabold text-[#15803D]">
                            ₹{Number(c.product_value || c.scheme_amount || 0).toLocaleString('en-IN')}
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
