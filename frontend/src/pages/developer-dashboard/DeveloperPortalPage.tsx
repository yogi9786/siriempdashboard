import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Database,
  FileSpreadsheet,
  LogOut,
  Package,
  RefreshCw,
  Search,
  ShoppingBag,
  Terminal,
  TrendingUp,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Users,
  MessageSquare,
  HelpCircle,
} from 'lucide-react';
import api from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import logoImg from '../../assets/siri samruddhi logo.png';
import { WhatsAppTemplatesPage } from '../manager-dashboard/whatsapp/WhatsAppTemplatesPage';
import { HelpRequestsPanel } from '../../components/shared/help/HelpRequestsPanel';

type DevTab = 'FULL_STOCK' | 'BILLING_STOCK' | 'BILLING_SALES' | 'COMPARE' | 'CUSTOMERS' | 'WHATSAPP' | 'HELP_REQUESTS';

interface SegregatedBucket {
  name: string;
  count: number;
  pcs: number;
  grs_wt: number;
  net_wt: number;
  mc: number;
  dia_amt: number;
  stn_amt: number;
}

interface FullStockItem {
  item_id: string;
  tagno: string;
  item_name: string;
  subitem: string;
  itemtype: string;
  pcs: number;
  grs_wt: number;
  net_wt: number;
  wastper: number;
  wastage: number;
  mcgrm: number;
  mc: number;
  diapcs: number;
  diawt: number;
  diaamt: number;
  stnpcs: number;
  stnwt: number;
  stnamt: number;
  recdate: string;
  counter: string;
  size: string;
  extrawt: number;
}

export const DeveloperPortalPage: React.FC = () => {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { error: toastError } = useToast();

  const [activeTab, setActiveTab] = useState<DevTab>('FULL_STOCK');

  // --- Developer Customer List State ---
  const [custSearch, setCustSearch] = useState('');
  const [custBranchId, setCustBranchId] = useState('all');
  const [custStatus, setCustStatus] = useState('all');
  const [custFromDate, setCustFromDate] = useState('');
  const [custToDate, setCustToDate] = useState('');
  const [custPage, setCustPage] = useState(1);
  const [custLoading, setCustLoading] = useState(false);
  const [custData, setCustData] = useState<{
    branches: Array<{ id: number; name: string; code: string }>;
    total: number;
    page: number;
    total_pages: number;
    items: Array<{
      id: number;
      activity_date: string | null;
      customer_name: string;
      phone_number: string;
      whatsapp_number: string;
      branch_name: string;
      employee_name: string;
      employee_code: string;
      status: string;
      visit_source: string;
      product_id: string;
      product_value: number;
      approval_status: string;
    }>;
  } | null>(null);

  const fetchDevCustomers = async (pageOverride?: number) => {
    try {
      setCustLoading(true);
      const params: Record<string, any> = { page: pageOverride ?? custPage, page_size: 50 };
      if (custBranchId !== 'all') params.branch_id = parseInt(custBranchId, 10);
      if (custStatus !== 'all') params.status_filter = custStatus;
      if (custSearch.trim()) params.search = custSearch.trim();
      if (custFromDate) params.from_date = custFromDate;
      if (custToDate) params.to_date = custToDate;
      const res = await api.get('/api/v1/developer/customers', { params });
      setCustData(res.data);
    } catch {
      toastError('Failed to fetch customer list.');
    } finally {
      setCustLoading(false);
    }
  };

  // --- Full Stock Excel State ---
  const [fsSearch, setFsSearch] = useState('');
  const [fsItemName, setFsItemName] = useState('');
  const [fsItemType, setFsItemType] = useState('');
  const [fsCounter, setFsCounter] = useState('');
  const [fsSubitem, setFsSubitem] = useState('');
  const [fsMinWt, setFsMinWt] = useState('');
  const [fsMaxWt, setFsMaxWt] = useState('');
  const [fsPage, setFsPage] = useState(1);
  const [fsLoading, setFsLoading] = useState(false);
  const [fsData, setFsData] = useState<{
    file_found: boolean;
    total_in_file: number;
    filtered_count: number;
    page: number;
    total_pages: number;
    items: FullStockItem[];
    filters: { item_names: string[]; itemtypes: string[]; counters: string[]; subitems: string[] };
    totals: Record<string, number>;
    by_itemtype: SegregatedBucket[];
    by_counter: SegregatedBucket[];
    by_item_name: SegregatedBucket[];
  } | null>(null);
  const [segView, setSegView] = useState<'itemtype' | 'counter' | 'item_name'>('counter');

  // --- Live Billing Stock API State ---
  const [bsTagno, setBsTagno] = useState('');
  const [bsTdate, setBsTdate] = useState('2026-07-28');
  const [bsGrsNet, setBsGrsNet] = useState<'NET' | 'GRS'>('NET');
  const [bsSearch, setBsSearch] = useState('');
  const [bsLoading, setBsLoading] = useState(false);
  const [bsError, setBsError] = useState<string | null>(null);
  const [bsData, setBsData] = useState<{
    count: number;
    columns: string[];
    items: Record<string, any>[];
    numeric_totals: Record<string, number>;
  } | null>(null);

  // --- Live Billing Sales API State ---
  const [salFdate, setSalFdate] = useState('2026-04-01');
  const [salTdate, setSalTdate] = useState('2026-12-28');
  const [salSearch, setSalSearch] = useState('');
  const [salLoading, setSalLoading] = useState(false);
  const [salError, setSalError] = useState<string | null>(null);
  const [salData, setSalData] = useState<{
    count: number;
    columns: string[];
    items: Record<string, any>[];
    numeric_totals: Record<string, number>;
  } | null>(null);

  // --- Stock Comparison (Excel vs Billing API) State ---
  const [cmpFilter, setCmpFilter] = useState<'all' | 'similar' | 'only_excel' | 'only_billing'>('all');
  const [cmpSearch, setCmpSearch] = useState('');
  const [cmpPage, setCmpPage] = useState(1);
  const [cmpLoading, setCmpLoading] = useState(false);
  const [cmpError, setCmpError] = useState<string | null>(null);
  const [cmpData, setCmpData] = useState<{
    summary: {
      excel_total_rows: number;
      excel_unique_tags: number;
      billing_total_rows: number;
      billing_unique_tags: number;
      similar_count: number;
      exact_wt_match_count: number;
      only_excel_count: number;
      only_billing_count: number;
      similarity_pct_of_billing: number;
    };
    filtered_count: number;
    page: number;
    total_pages: number;
    items: Array<{
      tagno: string;
      match_status: 'similar' | 'only_excel' | 'only_billing';
      item_name: string;
      counter: string;
      itemtype: string;
      excel_pcs: number | null;
      billing_pcs: number | null;
      excel_grs_wt: number | null;
      billing_grs_wt: number | null;
      excel_net_wt: number | null;
      billing_net_wt: number | null;
      excel_mc: number | null;
      billing_mc: number | null;
    }>;
  } | null>(null);

  const fetchFullStock = async (pageOverride?: number) => {
    try {
      setFsLoading(true);
      const params: Record<string, any> = {
        page: pageOverride ?? fsPage,
        page_size: 50,
      };
      if (fsSearch.trim()) params.search = fsSearch.trim();
      if (fsItemName) params.item_name = fsItemName;
      if (fsItemType) params.itemtype = fsItemType;
      if (fsCounter) params.counter = fsCounter;
      if (fsSubitem) params.subitem = fsSubitem;
      if (fsMinWt) params.min_net_wt = Number(fsMinWt);
      if (fsMaxWt) params.max_net_wt = Number(fsMaxWt);

      const res = await api.get('/api/v1/developer/stock-full', { params });
      setFsData(res.data);
    } catch (err: any) {
      toastError(err?.response?.data?.detail || 'Failed to load stock full.xlsx');
    } finally {
      setFsLoading(false);
    }
  };

  useEffect(() => {
    fetchFullStock(1);
  }, [fsItemName, fsItemType, fsCounter, fsSubitem]);

  const fetchBillingStock = async () => {
    try {
      setBsLoading(true);
      setBsError(null);
      const res = await api.post('/api/v1/developer/billing/stock', {
        tagno: bsTagno.trim(),
        tdate: bsTdate,
        grsnet_wt: bsGrsNet,
      });
      setBsData(res.data);
    } catch (err: any) {
      const msg = err?.response?.data?.detail || 'Failed to fetch Billing Stock API.';
      setBsError(msg);
      toastError(msg);
    } finally {
      setBsLoading(false);
    }
  };

  const fetchBillingSales = async () => {
    try {
      setSalLoading(true);
      setSalError(null);
      const res = await api.post('/api/v1/developer/billing/sales', {
        fdate: salFdate,
        tdate: salTdate,
      });
      setSalData(res.data);
    } catch (err: any) {
      const msg = err?.response?.data?.detail || 'Failed to fetch Billing Sales API.';
      setSalError(msg);
      toastError(msg);
    } finally {
      setSalLoading(false);
    }
  };

  const fetchComparison = async (pageOverride?: number, filterOverride?: string) => {
    try {
      setCmpLoading(true);
      setCmpError(null);
      const res = await api.post('/api/v1/developer/stock-compare', {
        tdate: bsTdate,
        grsnet_wt: bsGrsNet,
        match_filter: filterOverride ?? cmpFilter,
        search: cmpSearch.trim() || null,
        page: pageOverride ?? cmpPage,
        page_size: 50,
      });
      setCmpData(res.data);
    } catch (err: any) {
      const msg = err?.response?.data?.detail || 'Failed to compare Full Stock with Billing API.';
      setCmpError(msg);
      toastError(msg);
    } finally {
      setCmpLoading(false);
    }
  };

  const filteredBsItems = useMemo(() => {
    const items = bsData?.items || [];
    const q = bsSearch.trim().toLowerCase();
    if (!q) return items;
    return items.filter((row) =>
      Object.values(row).some((v) => String(v ?? '').toLowerCase().includes(q))
    );
  }, [bsData, bsSearch]);

  const filteredSalItems = useMemo(() => {
    const items = salData?.items || [];
    const q = salSearch.trim().toLowerCase();
    if (!q) return items;
    return items.filter((row) =>
      Object.values(row).some((v) => String(v ?? '').toLowerCase().includes(q))
    );
  }, [salData, salSearch]);

  const handleLogout = () => {
    logout();
    navigate('/developer/login', { replace: true });
  };

  const currentBuckets: SegregatedBucket[] =
    segView === 'itemtype'
      ? fsData?.by_itemtype || []
      : segView === 'item_name'
        ? fsData?.by_item_name || []
        : fsData?.by_counter || [];

  return (
    <div className="min-h-screen bg-[#0B0B0D] text-white flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-black border-b border-[#27272A] px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#18181B] border border-[#C6A45C]/50 p-1 flex items-center justify-center shrink-0">
            <img src={logoImg} alt="Siri Samruddhi" className="w-full h-full object-contain" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-sm sm:text-base font-black tracking-tight truncate">
                Developer Stock & Billing Console
              </h1>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#27272A] text-[#E5C378] border border-[#C6A45C]/40 hidden sm:inline-flex items-center gap-1">
                <Terminal className="w-3 h-3" />
                DEVELOPER
              </span>
            </div>
            <p className="text-[11px] text-[#A1A1AA] truncate">
              Signed in as {user?.full_name || 'Developer Admin'} ({user?.username})
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#27272A] hover:bg-rose-500/20 border border-[#3F3F46] hover:border-rose-500/40 text-xs font-bold text-[#E5C378] hover:text-rose-300 transition-colors cursor-pointer shrink-0"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-[1600px] mx-auto px-3 sm:px-6 py-5 space-y-5">
        {/* Section Tabs */}
        <div className="flex flex-wrap items-center gap-2 bg-[#18181B] border border-[#27272A] p-2 rounded-2xl">
          <button
            type="button"
            onClick={() => setActiveTab('FULL_STOCK')}
            className={`px-4 py-2 rounded-xl text-xs font-black inline-flex items-center gap-2 transition-colors cursor-pointer ${
              activeTab === 'FULL_STOCK'
                ? 'bg-[#C6A45C] text-black'
                : 'bg-[#27272A] text-[#D4D4D8] hover:bg-[#3F3F46]'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Full Stock (stock full.xlsx)</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('BILLING_STOCK');
              if (!bsData && !bsLoading) fetchBillingStock();
            }}
            className={`px-4 py-2 rounded-xl text-xs font-black inline-flex items-center gap-2 transition-colors cursor-pointer ${
              activeTab === 'BILLING_STOCK'
                ? 'bg-[#C6A45C] text-black'
                : 'bg-[#27272A] text-[#D4D4D8] hover:bg-[#3F3F46]'
            }`}
          >
            <Database className="w-4 h-4" />
            <span>Billing Stock API (ITEMWISE_STOCK)</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('BILLING_SALES');
              if (!salData && !salLoading) fetchBillingSales();
            }}
            className={`px-4 py-2 rounded-xl text-xs font-black inline-flex items-center gap-2 transition-colors cursor-pointer ${
              activeTab === 'BILLING_SALES'
                ? 'bg-[#C6A45C] text-black'
                : 'bg-[#27272A] text-[#D4D4D8] hover:bg-[#3F3F46]'
            }`}
          >
            <ShoppingBag className="w-4 h-4" />
            <span>Billing Sales API (SALES_DETAIL)</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('COMPARE');
              if (!cmpData && !cmpLoading) fetchComparison(1);
            }}
            className={`px-4 py-2 rounded-xl text-xs font-black inline-flex items-center gap-2 transition-colors cursor-pointer ${
              activeTab === 'COMPARE'
                ? 'bg-[#C6A45C] text-black'
                : 'bg-[#27272A] text-[#D4D4D8] hover:bg-[#3F3F46]'
            }`}
          >
            <Package className="w-4 h-4" />
            <span>Compare Full Stock vs Billing API</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('CUSTOMERS');
              if (!custData && !custLoading) fetchDevCustomers(1);
            }}
            className={`px-4 py-2 rounded-xl text-xs font-black inline-flex items-center gap-2 transition-colors cursor-pointer ${
              activeTab === 'CUSTOMERS'
                ? 'bg-[#C6A45C] text-black'
                : 'bg-[#27272A] text-[#D4D4D8] hover:bg-[#3F3F46]'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Customer List</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('WHATSAPP')}
            className={`px-4 py-2 rounded-xl text-xs font-black inline-flex items-center gap-2 transition-colors cursor-pointer ${
              activeTab === 'WHATSAPP'
                ? 'bg-[#C6A45C] text-black'
                : 'bg-[#27272A] text-[#D4D4D8] hover:bg-[#3F3F46]'
            }`}
          >
            <MessageSquare className="w-4 h-4" />
            <span>WhatsApp Outreach</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('HELP_REQUESTS')}
            className={`px-4 py-2 rounded-xl text-xs font-black inline-flex items-center gap-2 transition-colors cursor-pointer ${
              activeTab === 'HELP_REQUESTS'
                ? 'bg-[#C6A45C] text-black'
                : 'bg-[#27272A] text-[#D4D4D8] hover:bg-[#3F3F46]'
            }`}
          >
            <HelpCircle className="w-4 h-4" />
            <span>Help Center</span>
          </button>
        </div>

        {/* ==================== TAB 1: FULL STOCK (EXCEL) ==================== */}
        {activeTab === 'FULL_STOCK' && (
          <div className="space-y-4">
            {/* KPI Totals */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {[
                { label: 'Filtered Tags', value: (fsData?.totals?.total_items ?? 0).toLocaleString('en-IN'), sub: `of ${(fsData?.total_in_file ?? 0).toLocaleString('en-IN')} total` },
                { label: 'Total Pieces', value: (fsData?.totals?.total_pcs ?? 0).toLocaleString('en-IN'), sub: 'PCS' },
                { label: 'Total Gross Wt', value: `${(fsData?.totals?.total_grs_wt ?? 0).toLocaleString('en-IN')} g`, sub: 'Grams' },
                { label: 'Total Net Wt', value: `${(fsData?.totals?.total_net_wt ?? 0).toLocaleString('en-IN')} g`, sub: 'Grams' },
                { label: 'Total MC Value', value: `₹${Math.round(fsData?.totals?.total_mc ?? 0).toLocaleString('en-IN')}`, sub: 'Making Charges' },
                {
                  label: 'Dia + Stone Value',
                  value: `₹${Math.round((fsData?.totals?.total_dia_amt ?? 0) + (fsData?.totals?.total_stn_amt ?? 0)).toLocaleString('en-IN')}`,
                  sub: `Dia ${(fsData?.totals?.total_dia_wt ?? 0).toFixed(2)}ct • Stn ${(fsData?.totals?.total_stn_wt ?? 0).toFixed(2)}`,
                },
              ].map((kpi) => (
                <div
                  key={kpi.label}
                  className="rounded-2xl bg-[#18181B] border border-[#27272A] p-3.5 space-y-1"
                >
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#A1A1AA]">
                    {kpi.label}
                  </div>
                  <div className="text-lg font-black text-[#E5C378] truncate">{kpi.value}</div>
                  <div className="text-[10px] text-[#71717A]">{kpi.sub}</div>
                </div>
              ))}
            </div>

            {/* Filters */}
            <div className="rounded-2xl bg-[#18181B] border border-[#27272A] p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-2.5">
                <div className="relative xl:col-span-2">
                  <Search className="w-3.5 h-3.5 text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={fsSearch}
                    onChange={(e) => setFsSearch(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && fetchFullStock(1)}
                    placeholder="Search Tag No, Item, Counter..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#27272A] border border-[#3F3F46] text-xs text-white placeholder-[#71717A] focus:border-[#C6A45C] focus:outline-none"
                  />
                </div>

                <select
                  value={fsItemType}
                  onChange={(e) => { setFsPage(1); setFsItemType(e.target.value); }}
                  className="px-3 py-2 rounded-xl bg-[#27272A] border border-[#3F3F46] text-xs text-white cursor-pointer"
                >
                  <option value="">All Item Types</option>
                  {(fsData?.filters?.itemtypes || []).map((v) => (
                    <option key={v} value={v}>{v}</option>
                  ))}
                </select>

                <select
                  value={fsCounter}
                  onChange={(e) => { setFsPage(1); setFsCounter(e.target.value); }}
                  className="px-3 py-2 rounded-xl bg-[#27272A] border border-[#3F3F46] text-xs text-white cursor-pointer"
                >
                  <option value="">All Counters</option>
                  {(fsData?.filters?.counters || []).map((v) => (
                    <option key={v} value={v}>{v}</option>
                  ))}
                </select>

                <select
                  value={fsItemName}
                  onChange={(e) => { setFsPage(1); setFsItemName(e.target.value); }}
                  className="px-3 py-2 rounded-xl bg-[#27272A] border border-[#3F3F46] text-xs text-white cursor-pointer"
                >
                  <option value="">All Items</option>
                  {(fsData?.filters?.item_names || []).map((v) => (
                    <option key={v} value={v}>{v}</option>
                  ))}
                </select>

                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    step="0.01"
                    value={fsMinWt}
                    onChange={(e) => setFsMinWt(e.target.value)}
                    placeholder="Min Wt"
                    className="w-full px-2.5 py-2 rounded-xl bg-[#27272A] border border-[#3F3F46] text-xs text-white placeholder-[#71717A]"
                  />
                  <input
                    type="number"
                    step="0.01"
                    value={fsMaxWt}
                    onChange={(e) => setFsMaxWt(e.target.value)}
                    placeholder="Max Wt"
                    className="w-full px-2.5 py-2 rounded-xl bg-[#27272A] border border-[#3F3F46] text-xs text-white placeholder-[#71717A]"
                  />
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => { setFsPage(1); fetchFullStock(1); }}
                    className="flex-1 py-2 px-3 rounded-xl bg-[#C6A45C] hover:bg-[#b5934c] text-black text-xs font-black cursor-pointer"
                  >
                    Apply
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFsSearch('');
                      setFsItemName('');
                      setFsItemType('');
                      setFsCounter('');
                      setFsSubitem('');
                      setFsMinWt('');
                      setFsMaxWt('');
                      setFsPage(1);
                    }}
                    className="py-2 px-3 rounded-xl bg-[#27272A] hover:bg-[#3F3F46] border border-[#3F3F46] text-xs font-bold text-[#D4D4D8] cursor-pointer"
                  >
                    Reset
                  </button>
                </div>
              </div>
            </div>

            {/* Segregated Breakdown */}
            <div className="rounded-2xl bg-[#18181B] border border-[#27272A] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Package className="w-4 h-4 text-[#E5C378]" />
                  <h2 className="text-xs font-black uppercase tracking-wider text-[#E5C378]">
                    Segregated Stock Summary
                  </h2>
                </div>
                <div className="flex items-center gap-1.5">
                  {[
                    { id: 'counter', label: 'By Counter' },
                    { id: 'itemtype', label: 'By Item Type' },
                    { id: 'item_name', label: 'By Item Name' },
                  ].map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setSegView(b.id as any)}
                      className={`px-3 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                        segView === b.id
                          ? 'bg-[#C6A45C] text-black'
                          : 'bg-[#27272A] text-[#A1A1AA] hover:text-white'
                      }`}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5 max-h-60 overflow-y-auto pr-1">
                {currentBuckets.map((b) => (
                  <button
                    key={b.name}
                    type="button"
                    onClick={() => {
                      setFsPage(1);
                      if (segView === 'counter') setFsCounter(b.name === fsCounter ? '' : b.name);
                      else if (segView === 'itemtype') setFsItemType(b.name === fsItemType ? '' : b.name);
                      else setFsItemName(b.name === fsItemName ? '' : b.name);
                    }}
                    className="text-left rounded-xl bg-[#27272A]/80 hover:bg-[#3F3F46] border border-[#3F3F46] p-2.5 space-y-1 cursor-pointer transition-colors"
                  >
                    <div className="text-[11px] font-black text-white truncate" title={b.name}>
                      {b.name}
                    </div>
                    <div className="text-[10px] text-[#E5C378] font-bold">
                      {b.count.toLocaleString('en-IN')} tags • {b.pcs.toLocaleString('en-IN')} pcs
                    </div>
                    <div className="text-[10px] text-[#A1A1AA]">
                      Net: {b.net_wt.toLocaleString('en-IN')} g
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Full Stock Data Table */}
            <div className="rounded-2xl bg-[#18181B] border border-[#27272A] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-black border-b border-[#27272A] text-[10px] uppercase tracking-wider text-[#A1A1AA]">
                      <th className="py-3 px-3">Tag No</th>
                      <th className="py-3 px-3">Item Name</th>
                      <th className="py-3 px-3">Subitem</th>
                      <th className="py-3 px-3">Type</th>
                      <th className="py-3 px-3">Counter</th>
                      <th className="py-3 px-3 text-right">PCS</th>
                      <th className="py-3 px-3 text-right">Grs Wt</th>
                      <th className="py-3 px-3 text-right">Net Wt</th>
                      <th className="py-3 px-3 text-right">Wastage</th>
                      <th className="py-3 px-3 text-right">MC (₹)</th>
                      <th className="py-3 px-3 text-right">Dia Wt / Amt</th>
                      <th className="py-3 px-3 text-right">Stn Wt / Amt</th>
                      <th className="py-3 px-3">Rec Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#27272A]">
                    {fsLoading ? (
                      <tr>
                        <td colSpan={13} className="py-10 text-center text-[#A1A1AA]">
                          Loading stock full.xlsx...
                        </td>
                      </tr>
                    ) : (fsData?.items || []).length === 0 ? (
                      <tr>
                        <td colSpan={13} className="py-10 text-center text-[#A1A1AA]">
                          No stock items match your filters.
                        </td>
                      </tr>
                    ) : (
                      (fsData?.items || []).map((row, idx) => (
                        <tr key={`${row.tagno}-${idx}`} className="hover:bg-[#27272A]/60">
                          <td className="py-2.5 px-3 font-mono font-bold text-[#E5C378]">{row.tagno}</td>
                          <td className="py-2.5 px-3 font-bold text-white">{row.item_name}</td>
                          <td className="py-2.5 px-3 text-[#D4D4D8]">{row.subitem || '—'}</td>
                          <td className="py-2.5 px-3">{row.itemtype || '—'}</td>
                          <td className="py-2.5 px-3">{row.counter || '—'}</td>
                          <td className="py-2.5 px-3 text-right font-mono">{row.pcs}</td>
                          <td className="py-2.5 px-3 text-right font-mono">{row.grs_wt.toFixed(3)}</td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-400">
                            {row.net_wt.toFixed(3)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono">{row.wastage.toFixed(3)}</td>
                          <td className="py-2.5 px-3 text-right font-mono">
                            ₹{row.mc.toLocaleString('en-IN')}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-[11px]">
                            {row.diawt > 0 || row.diaamt > 0
                              ? `${row.diawt} / ₹${row.diaamt.toLocaleString('en-IN')}`
                              : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-[11px]">
                            {row.stnwt > 0 || row.stnamt > 0
                              ? `${row.stnwt} / ₹${row.stnamt.toLocaleString('en-IN')}`
                              : '—'}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[#A1A1AA]">{row.recdate || '—'}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              {fsData && (
                <div className="px-4 py-3 bg-black/50 border-t border-[#27272A] flex items-center justify-between text-xs text-[#A1A1AA]">
                  <span>
                    Page {fsData.page} of {fsData.total_pages} ({fsData.filtered_count.toLocaleString('en-IN')} items)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={fsData.page <= 1 || fsLoading}
                      onClick={() => {
                        const p = Math.max(1, fsData.page - 1);
                        setFsPage(p);
                        fetchFullStock(p);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-[#27272A] hover:bg-[#3F3F46] disabled:opacity-40 cursor-pointer inline-flex items-center gap-1 text-white"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" /> Prev
                    </button>
                    <button
                      type="button"
                      disabled={fsData.page >= fsData.total_pages || fsLoading}
                      onClick={() => {
                        const p = Math.min(fsData.total_pages, fsData.page + 1);
                        setFsPage(p);
                        fetchFullStock(p);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-[#27272A] hover:bg-[#3F3F46] disabled:opacity-40 cursor-pointer inline-flex items-center gap-1 text-white"
                    >
                      Next <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================== TAB 2: LIVE BILLING STOCK API ==================== */}
        {activeTab === 'BILLING_STOCK' && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-[#18181B] border border-[#27272A] p-4 flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-[10px] font-bold uppercase text-[#A1A1AA] mb-1">As-Of Date (tdate)</label>
                <input
                  type="date"
                  value={bsTdate}
                  onChange={(e) => setBsTdate(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-[#27272A] border border-[#3F3F46] text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-[#A1A1AA] mb-1">Tag No (Optional)</label>
                <input
                  type="text"
                  value={bsTagno}
                  onChange={(e) => setBsTagno(e.target.value)}
                  placeholder="e.g. 7231412"
                  className="px-3 py-2 rounded-xl bg-[#27272A] border border-[#3F3F46] text-xs text-white placeholder-[#71717A]"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-[#A1A1AA] mb-1">Weight Mode</label>
                <select
                  value={bsGrsNet}
                  onChange={(e) => setBsGrsNet(e.target.value as 'NET' | 'GRS')}
                  className="px-3 py-2 rounded-xl bg-[#27272A] border border-[#3F3F46] text-xs text-white"
                >
                  <option value="NET">NET</option>
                  <option value="GRS">GRS</option>
                </select>
              </div>
              <div className="flex-1 min-w-[200px]">
                <label className="block text-[10px] font-bold uppercase text-[#A1A1AA] mb-1">Quick Filter Results</label>
                <input
                  type="text"
                  value={bsSearch}
                  onChange={(e) => setBsSearch(e.target.value)}
                  placeholder="Filter fetched rows..."
                  className="w-full px-3 py-2 rounded-xl bg-[#27272A] border border-[#3F3F46] text-xs text-white placeholder-[#71717A]"
                />
              </div>
              <button
                type="button"
                onClick={fetchBillingStock}
                disabled={bsLoading}
                className="px-4 py-2 rounded-xl bg-[#C6A45C] hover:bg-[#b5934c] text-black text-xs font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${bsLoading ? 'animate-spin' : ''}`} />
                <span>{bsLoading ? 'Fetching...' : 'Fetch Live Stock'}</span>
              </button>
            </div>

            {bsError && (
              <div className="rounded-2xl bg-rose-500/10 border border-rose-500/40 p-4 text-xs text-rose-300 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{bsError}</span>
              </div>
            )}

            {bsData && (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
                  <div className="rounded-2xl bg-[#18181B] border border-[#27272A] p-3.5">
                    <div className="text-[10px] font-bold uppercase text-[#A1A1AA]">Live Rows</div>
                    <div className="text-lg font-black text-[#E5C378]">{filteredBsItems.length.toLocaleString('en-IN')}</div>
                  </div>
                  {Object.entries(bsData.numeric_totals || {}).slice(0, 5).map(([k, v]) => (
                    <div key={k} className="rounded-2xl bg-[#18181B] border border-[#27272A] p-3.5">
                      <div className="text-[10px] font-bold uppercase text-[#A1A1AA] truncate">{k}</div>
                      <div className="text-lg font-black text-white">{v.toLocaleString('en-IN')}</div>
                    </div>
                  ))}
                </div>

                <div className="rounded-2xl bg-[#18181B] border border-[#27272A] overflow-hidden">
                  <div className="overflow-x-auto max-h-[600px]">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="sticky top-0 bg-black border-b border-[#27272A] text-[10px] uppercase text-[#A1A1AA]">
                        <tr>
                          {(bsData.columns || []).map((col) => (
                            <th key={col} className="py-3 px-3 whitespace-nowrap">{col}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#27272A]">
                        {filteredBsItems.slice(0, 500).map((row, i) => (
                          <tr key={i} className="hover:bg-[#27272A]/60">
                            {(bsData.columns || []).map((col) => (
                              <td key={col} className="py-2 px-3 whitespace-nowrap font-mono text-[11px]">
                                {String(row[col] ?? '—')}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* ==================== TAB 3: LIVE BILLING SALES API ==================== */}
        {activeTab === 'BILLING_SALES' && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-[#18181B] border border-[#27272A] p-4 flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-[10px] font-bold uppercase text-[#A1A1AA] mb-1">From Date (fdate)</label>
                <input
                  type="date"
                  value={salFdate}
                  onChange={(e) => setSalFdate(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-[#27272A] border border-[#3F3F46] text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-[#A1A1AA] mb-1">To Date (tdate)</label>
                <input
                  type="date"
                  value={salTdate}
                  onChange={(e) => setSalTdate(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-[#27272A] border border-[#3F3F46] text-xs text-white"
                />
              </div>
              <div className="flex-1 min-w-[200px]">
                <label className="block text-[10px] font-bold uppercase text-[#A1A1AA] mb-1">Filter Sales Rows</label>
                <input
                  type="text"
                  value={salSearch}
                  onChange={(e) => setSalSearch(e.target.value)}
                  placeholder="Search invoice, customer, item, staff..."
                  className="w-full px-3 py-2 rounded-xl bg-[#27272A] border border-[#3F3F46] text-xs text-white placeholder-[#71717A]"
                />
              </div>
              <button
                type="button"
                onClick={fetchBillingSales}
                disabled={salLoading}
                className="px-4 py-2 rounded-xl bg-[#C6A45C] hover:bg-[#b5934c] text-black text-xs font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <TrendingUp className="w-3.5 h-3.5" />
                <span>{salLoading ? 'Fetching...' : 'Fetch Live Sales'}</span>
              </button>
            </div>

            {salError && (
              <div className="rounded-2xl bg-rose-500/10 border border-rose-500/40 p-4 text-xs text-rose-300 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{salError}</span>
              </div>
            )}

            {salData && (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
                  <div className="rounded-2xl bg-[#18181B] border border-[#27272A] p-3.5">
                    <div className="text-[10px] font-bold uppercase text-[#A1A1AA]">Sales Rows</div>
                    <div className="text-lg font-black text-[#E5C378]">{filteredSalItems.length.toLocaleString('en-IN')}</div>
                  </div>
                  {Object.entries(salData.numeric_totals || {}).slice(0, 5).map(([k, v]) => (
                    <div key={k} className="rounded-2xl bg-[#18181B] border border-[#27272A] p-3.5">
                      <div className="text-[10px] font-bold uppercase text-[#A1A1AA] truncate">{k}</div>
                      <div className="text-lg font-black text-white">{v.toLocaleString('en-IN')}</div>
                    </div>
                  ))}
                </div>

                <div className="rounded-2xl bg-[#18181B] border border-[#27272A] overflow-hidden">
                  <div className="overflow-x-auto max-h-[600px]">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="sticky top-0 bg-black border-b border-[#27272A] text-[10px] uppercase text-[#A1A1AA]">
                        <tr>
                          {(salData.columns || []).map((col) => (
                            <th key={col} className="py-3 px-3 whitespace-nowrap">{col}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#27272A]">
                        {filteredSalItems.slice(0, 500).map((row, i) => (
                          <tr key={i} className="hover:bg-[#27272A]/60">
                            {(salData.columns || []).map((col) => (
                              <td key={col} className="py-2 px-3 whitespace-nowrap font-mono text-[11px]">
                                {String(row[col] ?? '—')}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* ==================== TAB 4: COMPARE FULL STOCK VS BILLING API ==================== */}
        {activeTab === 'COMPARE' && (
          <div className="space-y-4">
            {cmpData && (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                <div className="rounded-2xl bg-[#18181B] border border-[#27272A] p-3.5">
                  <div className="text-[10px] font-bold uppercase text-[#A1A1AA]">Full Stock (Excel)</div>
                  <div className="text-lg font-black text-white">
                    {cmpData.summary.excel_unique_tags.toLocaleString('en-IN')}
                  </div>
                  <div className="text-[10px] text-[#71717A]">
                    {cmpData.summary.excel_total_rows.toLocaleString('en-IN')} rows
                  </div>
                </div>

                <div className="rounded-2xl bg-[#18181B] border border-[#27272A] p-3.5">
                  <div className="text-[10px] font-bold uppercase text-[#A1A1AA]">Billing API (Live)</div>
                  <div className="text-lg font-black text-[#E5C378]">
                    {cmpData.summary.billing_unique_tags.toLocaleString('en-IN')}
                  </div>
                  <div className="text-[10px] text-[#71717A]">
                    {cmpData.summary.billing_total_rows.toLocaleString('en-IN')} rows
                  </div>
                </div>

                <div className="rounded-2xl bg-emerald-950/40 border border-emerald-500/40 p-3.5">
                  <div className="text-[10px] font-bold uppercase text-emerald-300">Similar (In Both)</div>
                  <div className="text-lg font-black text-emerald-400">
                    {cmpData.summary.similar_count.toLocaleString('en-IN')}
                  </div>
                  <div className="text-[10px] text-emerald-300/80">
                    {cmpData.summary.similarity_pct_of_billing}% of Billing • {cmpData.summary.exact_wt_match_count.toLocaleString('en-IN')} exact wt
                  </div>
                </div>

                <div className="rounded-2xl bg-[#18181B] border border-[#27272A] p-3.5">
                  <div className="text-[10px] font-bold uppercase text-[#A1A1AA]">Only in Excel</div>
                  <div className="text-lg font-black text-amber-400">
                    {cmpData.summary.only_excel_count.toLocaleString('en-IN')}
                  </div>
                  <div className="text-[10px] text-[#71717A]">Not in Billing API</div>
                </div>

                <div className="rounded-2xl bg-[#18181B] border border-[#27272A] p-3.5">
                  <div className="text-[10px] font-bold uppercase text-[#A1A1AA]">Only in Billing API</div>
                  <div className="text-lg font-black text-sky-400">
                    {cmpData.summary.only_billing_count.toLocaleString('en-IN')}
                  </div>
                  <div className="text-[10px] text-[#71717A]">Not in stock full.xlsx</div>
                </div>
              </div>
            )}

            <div className="rounded-2xl bg-[#18181B] border border-[#27272A] p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: 'all', label: 'All Tags' },
                  { id: 'similar', label: 'Similar (Matched)' },
                  { id: 'only_excel', label: 'Only in Excel' },
                  { id: 'only_billing', label: 'Only in Billing API' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      const next = f.id as any;
                      setCmpFilter(next);
                      setCmpPage(1);
                      fetchComparison(1, next);
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                      cmpFilter === f.id
                        ? 'bg-[#C6A45C] text-black'
                        : 'bg-[#27272A] text-[#D4D4D8] hover:bg-[#3F3F46]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={cmpSearch}
                  onChange={(e) => setCmpSearch(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && fetchComparison(1)}
                  placeholder="Search Tag, Item, Counter..."
                  className="px-3 py-2 rounded-xl bg-[#27272A] border border-[#3F3F46] text-xs text-white placeholder-[#71717A]"
                />
                <button
                  type="button"
                  onClick={() => fetchComparison(1)}
                  disabled={cmpLoading}
                  className="px-4 py-2 rounded-xl bg-[#C6A45C] hover:bg-[#b5934c] text-black text-xs font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${cmpLoading ? 'animate-spin' : ''}`} />
                  <span>{cmpLoading ? 'Comparing...' : 'Compare Now'}</span>
                </button>
              </div>
            </div>

            {cmpError && (
              <div className="rounded-2xl bg-rose-500/10 border border-rose-500/40 p-4 text-xs text-rose-300 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{cmpError}</span>
              </div>
            )}

            <div className="rounded-2xl bg-[#18181B] border border-[#27272A] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-black border-b border-[#27272A] text-[10px] uppercase text-[#A1A1AA]">
                      <th className="py-3 px-3">Tag No</th>
                      <th className="py-3 px-3">Match Status</th>
                      <th className="py-3 px-3">Item Name</th>
                      <th className="py-3 px-3">Counter</th>
                      <th className="py-3 px-3">Type</th>
                      <th className="py-3 px-3 text-right">Excel PCS</th>
                      <th className="py-3 px-3 text-right">Billing PCS</th>
                      <th className="py-3 px-3 text-right">Excel Net Wt</th>
                      <th className="py-3 px-3 text-right">Billing Net Wt</th>
                      <th className="py-3 px-3 text-right">Excel MC</th>
                      <th className="py-3 px-3 text-right">Billing MC</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#27272A]">
                    {cmpLoading ? (
                      <tr>
                        <td colSpan={11} className="py-10 text-center text-[#A1A1AA]">
                          Comparing stock full.xlsx with live Billing API...
                        </td>
                      </tr>
                    ) : (cmpData?.items || []).length === 0 ? (
                      <tr>
                        <td colSpan={11} className="py-10 text-center text-[#A1A1AA]">
                          No comparison rows found.
                        </td>
                      </tr>
                    ) : (
                      (cmpData?.items || []).map((row) => (
                        <tr key={row.tagno} className="hover:bg-[#27272A]/60">
                          <td className="py-2.5 px-3 font-mono font-bold text-[#E5C378]">{row.tagno}</td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                                row.match_status === 'similar'
                                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                  : row.match_status === 'only_excel'
                                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                                    : 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                              }`}
                            >
                              {row.match_status === 'similar'
                                ? 'Similar'
                                : row.match_status === 'only_excel'
                                  ? 'Only Excel'
                                  : 'Only Billing'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 font-bold text-white">{row.item_name || '—'}</td>
                          <td className="py-2.5 px-3">{row.counter || '—'}</td>
                          <td className="py-2.5 px-3">{row.itemtype || '—'}</td>
                          <td className="py-2.5 px-3 text-right font-mono">{row.excel_pcs ?? '—'}</td>
                          <td className="py-2.5 px-3 text-right font-mono">{row.billing_pcs ?? '—'}</td>
                          <td className="py-2.5 px-3 text-right font-mono">
                            {row.excel_net_wt !== null ? row.excel_net_wt.toFixed(3) : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono">
                            {row.billing_net_wt !== null ? row.billing_net_wt.toFixed(3) : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono">
                            {row.excel_mc !== null ? `₹${row.excel_mc.toLocaleString('en-IN')}` : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono">
                            {row.billing_mc !== null ? `₹${row.billing_mc.toLocaleString('en-IN')}` : '—'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {cmpData && (
                <div className="px-4 py-3 bg-black/50 border-t border-[#27272A] flex items-center justify-between text-xs text-[#A1A1AA]">
                  <span>
                    Page {cmpData.page} of {cmpData.total_pages} ({cmpData.filtered_count.toLocaleString('en-IN')} tags)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={cmpData.page <= 1 || cmpLoading}
                      onClick={() => {
                        const p = Math.max(1, cmpData.page - 1);
                        setCmpPage(p);
                        fetchComparison(p);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-[#27272A] hover:bg-[#3F3F46] disabled:opacity-40 cursor-pointer inline-flex items-center gap-1 text-white"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" /> Prev
                    </button>
                    <button
                      type="button"
                      disabled={cmpData.page >= cmpData.total_pages || cmpLoading}
                      onClick={() => {
                        const p = Math.min(cmpData.total_pages, cmpData.page + 1);
                        setCmpPage(p);
                        fetchComparison(p);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-[#27272A] hover:bg-[#3F3F46] disabled:opacity-40 cursor-pointer inline-flex items-center gap-1 text-white"
                    >
                      Next <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================== TAB 5: CUSTOMER LIST ==================== */}
        {activeTab === 'CUSTOMERS' && (
          <div className="space-y-4">
            <div className="bg-[#18181B] border border-[#27272A] rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-center">
              <div className="relative lg:col-span-2">
                <Search className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={custSearch}
                  onChange={(e) => setCustSearch(e.target.value)}
                  placeholder="Search customer, phone, tag..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-black border border-[#3F3F46] text-xs text-white"
                />
              </div>
              <select
                value={custBranchId}
                onChange={(e) => setCustBranchId(e.target.value)}
                className="px-3 py-2 rounded-xl bg-black border border-[#3F3F46] text-xs text-white font-bold cursor-pointer"
              >
                <option value="all">All Showrooms</option>
                {(custData?.branches || []).map((b) => (
                  <option key={b.id} value={b.id.toString()}>
                    {b.name}
                  </option>
                ))}
              </select>
              <select
                value={custStatus}
                onChange={(e) => setCustStatus(e.target.value)}
                className="px-3 py-2 rounded-xl bg-black border border-[#3F3F46] text-xs text-white font-bold cursor-pointer"
              >
                <option value="all">All Outcomes</option>
                <option value="Sold">Sold</option>
                <option value="Advance Paid">Advance Paid</option>
                <option value="Exchange">Exchange</option>
                <option value="Interested">Interested</option>
                <option value="In Hold / Follow Up">In Hold / Follow Up</option>
                <option value="Window Shopping">Window Shopping</option>
                <option value="Lost">Lost</option>
              </select>
              <input
                type="date"
                value={custFromDate}
                onChange={(e) => setCustFromDate(e.target.value)}
                className="px-2.5 py-2 rounded-xl bg-black border border-[#3F3F46] text-xs text-white"
              />
              <button
                type="button"
                onClick={() => {
                  setCustPage(1);
                  fetchDevCustomers(1);
                }}
                className="px-4 py-2 rounded-xl bg-[#C6A45C] text-black text-xs font-black cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${custLoading ? 'animate-spin' : ''}`} />
                <span>Load Customers</span>
              </button>
            </div>

            <div className="bg-[#18181B] border border-[#27272A] rounded-2xl overflow-hidden">
              <div className="md:hidden divide-y divide-[#27272A]">
                {(custData?.items || []).map((c) => (
                  <div key={c.id} className="p-4 space-y-1.5 text-xs">
                    <div className="flex justify-between gap-2">
                      <span className="font-bold text-white">{c.customer_name}</span>
                      <span className="font-mono font-bold text-[#10B981]">
                        ₹{c.product_value.toLocaleString('en-IN')}
                      </span>
                    </div>
                    <p className="text-[#A1A1AA] font-mono">
                      {c.phone_number || c.whatsapp_number || '—'} • {c.branch_name}
                    </p>
                    <p className="text-[#A1A1AA]">
                      {c.activity_date || '—'} • {c.status} • {c.employee_name}
                    </p>
                  </div>
                ))}
              </div>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full min-w-[900px] text-left text-xs border-collapse">
                  <thead className="bg-black text-[#A1A1AA] uppercase font-bold text-[10px]">
                    <tr>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Customer</th>
                      <th className="px-4 py-3">Phone / WA</th>
                      <th className="px-4 py-3">Showroom</th>
                      <th className="px-4 py-3">Staff</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Product ID</th>
                      <th className="px-4 py-3 text-right">Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#27272A]">
                    {(custData?.items || []).length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-4 py-8 text-center text-[#71717A]">
                          {custLoading ? 'Loading customers...' : 'No customers found.'}
                        </td>
                      </tr>
                    ) : (
                      (custData?.items || []).map((c) => (
                        <tr key={c.id} className="hover:bg-white/5">
                          <td className="px-4 py-3 font-mono text-[#A1A1AA]">{c.activity_date || '—'}</td>
                          <td className="px-4 py-3 font-bold text-white">{c.customer_name}</td>
                          <td className="px-4 py-3 font-mono text-[#D4D4D8]">{c.phone_number || c.whatsapp_number || '—'}</td>
                          <td className="px-4 py-3 text-[#E5C378]">{c.branch_name}</td>
                          <td className="px-4 py-3 text-[#D4D4D8]">{c.employee_name}</td>
                          <td className="px-4 py-3 font-semibold text-[#34D399]">{c.status}</td>
                          <td className="px-4 py-3 font-mono text-[#A1A1AA]">{c.product_id || '—'}</td>
                          <td className="px-4 py-3 text-right font-mono font-bold text-[#10B981]">
                            ₹{c.product_value.toLocaleString('en-IN')}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              {custData && (
                <div className="px-4 py-3 bg-black/50 border-t border-[#27272A] flex items-center justify-between text-xs text-[#A1A1AA]">
                  <span>
                    Page {custData.page} of {custData.total_pages} ({custData.total.toLocaleString('en-IN')} customers)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={custData.page <= 1 || custLoading}
                      onClick={() => {
                        const p = Math.max(1, custData.page - 1);
                        setCustPage(p);
                        fetchDevCustomers(p);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-[#27272A] hover:bg-[#3F3F46] disabled:opacity-40 cursor-pointer inline-flex items-center gap-1 text-white"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" /> Prev
                    </button>
                    <button
                      type="button"
                      disabled={custData.page >= custData.total_pages || custLoading}
                      onClick={() => {
                        const p = Math.min(custData.total_pages, custData.page + 1);
                        setCustPage(p);
                        fetchDevCustomers(p);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-[#27272A] hover:bg-[#3F3F46] disabled:opacity-40 cursor-pointer inline-flex items-center gap-1 text-white"
                    >
                      Next <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================== TAB 6: WHATSAPP OUTREACH ==================== */}
        {activeTab === 'WHATSAPP' && (
          <div className="bg-[#FAF8F3] text-[#1D1D1B] rounded-2xl sm:rounded-3xl p-4 sm:p-6">
            <WhatsAppTemplatesPage />
          </div>
        )}

        {/* ==================== TAB 7: EMPLOYEE HELP REQUESTS ==================== */}
        {activeTab === 'HELP_REQUESTS' && (
          <div className="bg-[#FAF8F3] text-[#1D1D1B] rounded-2xl sm:rounded-3xl p-4 sm:p-6">
            <HelpRequestsPanel portal="DEVELOPER" />
          </div>
        )}
      </main>
    </div>
  );
};
