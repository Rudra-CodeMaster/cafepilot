import { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Calendar,
  Download,
  IndianRupee,
  RefreshCw,
  Search,
  SlidersHorizontal,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  apiDownloadCustomExcel,
  apiDownloadSalesExcel,
  apiFetchAnalytics,
  type AnalyticsMode,
  type AnalyticsParams,
  type AnalyticsResponse,
} from '../lib/api';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const CUSTOM_COLUMN_OPTIONS = [
  { key: 'order_id', label: 'Order #' },
  { key: 'date', label: 'Date (IST)' },
  { key: 'time', label: 'Time' },
  { key: 'table', label: 'Table' },
  { key: 'customer_name', label: 'Customer Name' },
  { key: 'items', label: 'Food Items' },
  { key: 'qty', label: 'Quantity' },
  { key: 'price', label: 'Price / Amount' },
];

export default function SalesAnalysis() {
  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);

  const [mode, setMode] = useState<AnalyticsMode>('fy');
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth() + 1);
  const [fyStartMonth, setFyStartMonth] = useState(4); // April (Indian FY)
  const [startDate, setStartDate] = useState(
    `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`
  );
  const [endDate, setEndDate] = useState(todayStr);

  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState('');

  const [orderSearch, setOrderSearch] = useState('');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest' | 'highest' | 'lowest'>('newest');

  // Custom Export Modal State
  const [isCustomModalOpen, setIsCustomModalOpen] = useState(false);
  const [customCols, setCustomCols] = useState<string[]>([
    'order_id',
    'date',
    'table',
    'customer_name',
    'items',
    'qty',
    'price',
  ]);
  const [includeTotal, setIncludeTotal] = useState(true);
  const [isCustomExporting, setIsCustomExporting] = useState(false);

  const buildParams = (): AnalyticsParams => {
    if (mode === 'day') return { mode: 'day', date: selectedDate };
    if (mode === 'month') return { mode: 'month', year: selectedYear, month: selectedMonth };
    if (mode === 'range') return { mode: 'range', start_date: startDate, end_date: endDate };
    return { mode: 'fy', year: selectedYear, fy_start_month: fyStartMonth };
  };

  const loadAnalytics = async (silent = false) => {
    if (!silent) setIsLoading(true);
    setError('');
    try {
      const res = await apiFetchAnalytics(buildParams());
      setData(res);
    } catch (err: any) {
      if (!silent) setError(err.message || 'Failed to load analytics');
    } finally {
      if (!silent) setIsLoading(false);
    }
  };

  useEffect(() => {
    loadAnalytics(false);
    const interval = setInterval(() => loadAnalytics(true), 5000);
    return () => clearInterval(interval);
  }, [mode, selectedDate, selectedYear, selectedMonth, fyStartMonth, startDate, endDate]);

  const handleFullExport = async () => {
    setIsExporting(true);
    try {
      await apiDownloadSalesExcel(buildParams());
    } catch (err: any) {
      alert(err.message || 'Failed to export Excel report');
    } finally {
      setIsExporting(false);
    }
  };

  const handleCustomExport = async () => {
    if (customCols.length === 0) return;
    setIsCustomExporting(true);
    try {
      await apiDownloadCustomExcel(buildParams(), customCols, includeTotal);
      setIsCustomModalOpen(false);
    } catch (err: any) {
      alert(err.message || 'Failed to export custom list');
    } finally {
      setIsCustomExporting(false);
    }
  };

  const filteredOrders = useMemo(() => {
    if (!data) return [];
    const q = orderSearch.trim().toLowerCase();
    const list = data.orders.filter((o) => {
      if (!q) return true;
      return (
        String(o.order_id).includes(q) ||
        `table ${o.table_number}`.includes(q) ||
        o.customer_name.toLowerCase().includes(q) ||
        o.items_summary.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortOrder === 'oldest') return a.order_id - b.order_id;
      if (sortOrder === 'highest') return b.total_amount - a.total_amount;
      if (sortOrder === 'lowest') return a.total_amount - b.total_amount;
      return b.order_id - a.order_id;
    });
  }, [data, orderSearch, sortOrder]);

  const maxDailyRevenue = useMemo(() => {
    if (!data || data.daily_trend.length === 0) return 0;
    return Math.max(...data.daily_trend.map((d) => d.revenue));
  }, [data]);

  const maxItemRev = useMemo(() => {
    if (!data || data.best_selling_items.length === 0) return 1;
    return Math.max(...data.best_selling_items.map((i) => i.revenue), 1);
  }, [data]);

  const maxCatRev = useMemo(() => {
    if (!data || data.category_revenue.length === 0) return 1;
    return Math.max(...data.category_revenue.map((c) => c.revenue), 1);
  }, [data]);

  const firstOrderDate = useMemo(() => {
    if (!data || data.daily_trend.length === 0) return null;
    return data.daily_trend[0].date;
  }, [data]);

  const yearOptions = [2024, 2025, 2026, 2027, 2028];

  const getItemQtyCount = (summary: string) => {
    const matches = summary.match(/x(\d+)/g);
    if (!matches) return 1;
    return matches.reduce((acc, m) => acc + Number(m.slice(1)), 0);
  };

  return (
    <section className="mt-8 space-y-6">
      {/* Top Controls Card */}
      <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-stone-900">
              <BarChart3 className="h-5 w-5 text-amber-700" />
              Sales &amp; Revenue Analysis
            </h2>
            <p className="mt-0.5 text-xs text-stone-500">
              Preview daily, monthly, financial year, or custom date ranges and export Excel reports.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => loadAnalytics(false)}
              disabled={isLoading}
              className="flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-bold text-stone-700 transition hover:bg-stone-100 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>

            <button
              onClick={handleFullExport}
              disabled={isExporting || !data}
              className="flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              {isExporting ? 'Exporting...' : 'Download Excel (.xlsx)'}
            </button>

            <button
              onClick={() => setIsCustomModalOpen(true)}
              disabled={!data}
              className="flex items-center gap-1.5 rounded-xl border border-emerald-700 bg-white px-4 py-2 text-xs font-bold text-emerald-800 shadow-xs transition hover:bg-emerald-50 disabled:opacity-50 cursor-pointer"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Custom Export (.xlsx)
            </button>
          </div>
        </div>

        {/* Mode Switcher */}
        <div className="mt-4 flex flex-wrap gap-2">
          {(
            [
              { id: 'day', label: 'Daily' },
              { id: 'month', label: 'Monthly' },
              { id: 'fy', label: 'Financial Year' },
              { id: 'range', label: 'Custom Range' },
            ] as { id: AnalyticsMode; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              onClick={() => setMode(tab.id)}
              className={`rounded-full px-4 py-1.5 text-xs font-bold transition cursor-pointer ${
                mode === tab.id
                  ? 'bg-amber-700 text-white shadow-xs'
                  : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Filter Inputs */}
        <div className="mt-4 flex flex-col gap-3 border-t border-stone-100 pt-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-wrap items-end gap-3">
            {mode === 'day' && (
              <div>
                <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-stone-500">
                  Select Date
                </label>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-900 outline-none focus:border-amber-700"
                />
              </div>
            )}

            {mode === 'month' && (
              <>
                <div>
                  <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-stone-500">
                    Month
                  </label>
                  <select
                    value={selectedMonth}
                    onChange={(e) => setSelectedMonth(Number(e.target.value))}
                    className="rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-900 outline-none focus:border-amber-700"
                  >
                    {MONTHS.map((m, idx) => (
                      <option key={m} value={idx + 1}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-stone-500">
                    Year
                  </label>
                  <select
                    value={selectedYear}
                    onChange={(e) => setSelectedYear(Number(e.target.value))}
                    className="rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-900 outline-none focus:border-amber-700"
                  >
                    {yearOptions.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            {mode === 'fy' && (
              <>
                <div>
                  <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-stone-500">
                    Period Cycle
                  </label>
                  <select
                    value={fyStartMonth}
                    onChange={(e) => setFyStartMonth(Number(e.target.value))}
                    className="rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-900 outline-none focus:border-amber-700"
                  >
                    <option value={4}>Apr – Mar (Indian FY)</option>
                    <option value={1}>Jan – Dec (Calendar Year)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-stone-500">
                    Starting Year
                  </label>
                  <select
                    value={selectedYear}
                    onChange={(e) => setSelectedYear(Number(e.target.value))}
                    className="rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-900 outline-none focus:border-amber-700"
                  >
                    {yearOptions.map((y) => (
                      <option key={y} value={y}>
                        {fyStartMonth === 4 ? `${y}-${String(y + 1).slice(2)}` : y}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            {mode === 'range' && (
              <>
                <div>
                  <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-stone-500">
                    From
                  </label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-900 outline-none focus:border-amber-700"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-stone-500">
                    To
                  </label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-900 outline-none focus:border-amber-700"
                  />
                </div>
              </>
            )}
          </div>

          {data && (
            <div className="inline-flex items-center gap-1.5 rounded-xl bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900">
              <Calendar className="h-3.5 w-3.5 text-amber-700" />
              {data.period_label}
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
          {error}
        </div>
      )}

      {data && (
        <>
          {/* KPI Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-stone-200 bg-white p-5">
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-stone-500">
                <IndianRupee className="h-3.5 w-3.5" />
                Period Revenue
              </p>
              <p className="mt-2 text-3xl font-extrabold text-emerald-700">
                ₹{data.total_revenue.toLocaleString('en-IN')}
              </p>
            </div>

            <div className="rounded-2xl border border-stone-200 bg-white p-5">
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-stone-500">
                <BarChart3 className="h-3.5 w-3.5" />
                Orders Completed
              </p>
              <p className="mt-2 text-3xl font-extrabold text-stone-900">
                {data.total_orders}
              </p>
            </div>

            <div className="rounded-2xl border border-stone-200 bg-white p-5">
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-stone-500">
                <TrendingUp className="h-3.5 w-3.5" />
                Avg. Order Value
              </p>
              <p className="mt-2 text-3xl font-extrabold text-stone-900">
                ₹{Math.round(data.average_order_value).toLocaleString('en-IN')}
              </p>
            </div>
          </div>

          {/* Revenue Trend Chart */}
          <div className="rounded-2xl border border-stone-200 bg-white p-5">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-sm font-bold text-stone-900">
                Revenue Trend (IST)
              </h3>
              <span className="text-xs font-semibold text-stone-500">
                Peak day: ₹{maxDailyRevenue.toLocaleString('en-IN')}
              </span>
            </div>

            {data.daily_trend.length === 0 ? (
              <div className="rounded-xl border border-dashed border-stone-200 py-10 text-center text-xs text-stone-400">
                No revenue recorded for this period.
              </div>
            ) : (
              <div className="flex h-44 items-end gap-3 overflow-x-auto pb-2 pt-4">
                {data.daily_trend.map((d) => {
                  const pct = maxDailyRevenue > 0 ? (d.revenue / maxDailyRevenue) * 100 : 0;
                  const shortDate = new Date(`${d.date}T00:00:00`)
                    .toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })
                    .replace(' ', '-')
                    .toUpperCase();

                  return (
                    <div
                      key={d.date}
                      className="flex min-w-[60px] flex-1 flex-col items-center gap-1.5"
                    >
                      <span className="text-[10px] font-bold text-stone-700">
                        ₹{d.revenue.toLocaleString('en-IN')}
                      </span>
                      <div className="flex h-28 w-full max-w-[48px] items-end rounded-t-lg bg-stone-100">
                        <div
                          className="w-full rounded-t-lg bg-amber-700 transition-all"
                          style={{ height: `${Math.max(pct, 6)}%` }}
                        />
                      </div>
                      <span className="text-[10px] font-semibold text-stone-500">
                        {shortDate}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Best-Selling Items & Category Revenue */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="rounded-2xl border border-stone-200 bg-white p-5">
              <h3 className="mb-4 text-sm font-bold text-stone-900">
                Best-Selling Items
              </h3>
              {data.best_selling_items.length === 0 ? (
                <p className="text-xs text-stone-400">No item sales yet.</p>
              ) : (
                <div className="space-y-3.5">
                  {data.best_selling_items.map((item) => (
                    <div key={item.name}>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-stone-900">
                          {item.name}{' '}
                          <span className="font-normal text-stone-400">
                            {item.category}
                          </span>
                        </span>
                        <span className="font-bold text-stone-800">
                          {item.quantity_sold} sold{' '}
                          <span className="ml-2 text-emerald-700">
                            ₹{item.revenue.toLocaleString('en-IN')}
                          </span>
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-stone-100">
                        <div
                          className="h-full rounded-full bg-amber-600"
                          style={{ width: `${(item.revenue / maxItemRev) * 100}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-stone-200 bg-white p-5">
              <h3 className="mb-4 text-sm font-bold text-stone-900">
                Category Revenue
              </h3>
              {data.category_revenue.length === 0 ? (
                <p className="text-xs text-stone-400">No category sales yet.</p>
              ) : (
                <div className="space-y-3.5">
                  {data.category_revenue.map((cat) => (
                    <div key={cat.category}>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-stone-900">
                          {cat.category}
                        </span>
                        <span className="font-bold text-stone-800">
                          {cat.quantity_sold} sold{' '}
                          <span className="ml-2 text-emerald-700">
                            ₹{cat.revenue.toLocaleString('en-IN')}
                          </span>
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-stone-100">
                        <div
                          className="h-full rounded-full bg-emerald-700"
                          style={{ width: `${(cat.revenue / maxCatRev) * 100}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Orders Preview Table */}
          <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white">
            <div className="flex flex-col gap-3 border-b border-stone-100 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-sm font-bold text-stone-900">
                  Orders Preview ({filteredOrders.length})
                </h3>
                <p className="mt-0.5 text-xs text-stone-500">
                  Showing total:{' '}
                  <span className="font-bold text-emerald-700">
                    ₹{data.total_revenue.toLocaleString('en-IN')}
                  </span>
                  {firstOrderDate && ` • First order date: ${firstOrderDate}`}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
                  <input
                    type="text"
                    value={orderSearch}
                    onChange={(e) => setOrderSearch(e.target.value)}
                    placeholder="Search table, guest, item..."
                    className="w-48 rounded-xl border border-stone-200 bg-stone-50 py-1.5 pl-8 pr-3 text-xs text-stone-900 outline-none focus:border-amber-700 focus:bg-white"
                  />
                </div>

                <select
                  value={sortOrder}
                  onChange={(e) => setSortOrder(e.target.value as any)}
                  className="rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 outline-none focus:border-amber-700"
                >
                  <option value="newest">Newest First</option>
                  <option value="oldest">Oldest First</option>
                  <option value="highest">Highest Amount</option>
                  <option value="lowest">Lowest Amount</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-stone-100 bg-stone-50 text-[11px] font-bold uppercase tracking-wider text-stone-500">
                  <tr>
                    <th className="px-5 py-3">#</th>
                    <th className="px-5 py-3">Date &amp; Time</th>
                    <th className="px-5 py-3">Table</th>
                    <th className="px-5 py-3">Customer</th>
                    <th className="px-5 py-3">Items</th>
                    <th className="px-5 py-3">Qty</th>
                    <th className="px-5 py-3 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {filteredOrders.length === 0 ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="px-5 py-10 text-center text-stone-400"
                      >
                        No orders match this filter.
                      </td>
                    </tr>
                  ) : (
                    filteredOrders.map((o) => {
                      const qty = getItemQtyCount(o.items_summary);
                      return (
                        <tr key={o.order_id} className="hover:bg-stone-50/70">
                          <td className="px-5 py-3 font-mono font-bold text-stone-700">
                            #{o.order_id}
                          </td>
                          <td className="px-5 py-3 text-stone-500">
                            {o.date} {o.time}
                          </td>
                          <td className="px-5 py-3 font-bold text-amber-800">
                            Table {o.table_number}
                          </td>
                          <td className="px-5 py-3 font-semibold text-stone-900">
                            {o.customer_name}
                          </td>
                          <td className="px-5 py-3 text-stone-600">
                            {o.items_summary}
                          </td>
                          <td className="px-5 py-3">
                            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                              {qty} {qty === 1 ? 'item' : 'items'}
                            </span>
                          </td>
                          <td className="px-5 py-3 text-right font-bold text-emerald-700">
                            ₹{o.total_amount.toLocaleString('en-IN')}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Custom Export Modal */}
      {isCustomModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => setIsCustomModalOpen(false)}
            className="fixed inset-0 bg-stone-900/60 backdrop-blur-xs"
          />

          <div className="relative z-10 w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div>
                <h3 className="text-lg font-bold text-stone-900">
                  Custom Customer / Order Export
                </h3>
                <p className="mt-0.5 text-xs text-stone-500">
                  Uses active filter: <span className="font-bold">{data?.period_label}</span>
                </p>
              </div>
              <button
                onClick={() => setIsCustomModalOpen(false)}
                className="rounded-full p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4">
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-stone-500">
                Select Columns to Include
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                {CUSTOM_COLUMN_OPTIONS.map((col) => {
                  const checked = customCols.includes(col.key);
                  return (
                    <label
                      key={col.key}
                      className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                        checked
                          ? 'border-amber-600 bg-amber-50 text-amber-900'
                          : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setCustomCols((prev) =>
                            prev.includes(col.key)
                              ? prev.filter((c) => c !== col.key)
                              : [...prev, col.key]
                          )
                        }
                        className="accent-amber-700"
                      />
                      {col.label}
                    </label>
                  );
                })}
              </div>
            </div>

            <label className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2.5 text-xs font-bold text-emerald-900 cursor-pointer">
              <input
                type="checkbox"
                checked={includeTotal}
                onChange={(e) => setIncludeTotal(e.target.checked)}
                className="accent-emerald-700"
              />
              Include TOTAL row (Total Qty &amp; Total Amount) at bottom
            </label>

            <div className="mt-5 flex gap-2.5">
              <button
                type="button"
                onClick={() => setIsCustomModalOpen(false)}
                className="flex-1 rounded-xl border border-stone-200 py-2.5 text-xs font-bold text-stone-700 hover:bg-stone-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={customCols.length === 0 || isCustomExporting}
                onClick={handleCustomExport}
                className="flex-1 rounded-xl bg-emerald-700 py-2.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
              >
                {isCustomExporting ? 'Exporting...' : 'Download Excel'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}