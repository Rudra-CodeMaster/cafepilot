import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  BarChart3,
  Calendar,
  Download,
  IndianRupee,
  Loader2,
  Package,
  RefreshCw,
  Search,
  ShoppingBag,
  TrendingUp,
} from 'lucide-react';
import {
  apiDownloadSalesExcel,
  apiFetchAnalytics,
  type AnalyticsMode,
  type AnalyticsParams,
  type AnalyticsResponse,
} from '../lib/api';

const MONTHS = [
  { value: 1, label: 'January' },
  { value: 2, label: 'February' },
  { value: 3, label: 'March' },
  { value: 4, label: 'April' },
  { value: 5, label: 'May' },
  { value: 6, label: 'June' },
  { value: 7, label: 'July' },
  { value: 8, label: 'August' },
  { value: 9, label: 'September' },
  { value: 10, label: 'October' },
  { value: 11, label: 'November' },
  { value: 12, label: 'December' },
];

const SHORT_MONTHS = [
  'JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN',
  'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC',
];

const FY_START_OPTIONS = [
  { value: 4, label: 'Apr – Mar (Indian FY)' },
  { value: 1, label: 'Jan – Dec (Calendar Year)' },
  { value: 7, label: 'Jul – Jun' },
  { value: 10, label: 'Oct – Sep' },
];

type SortOption = 'newest' | 'oldest' | 'amount_high' | 'amount_low' | 'qty_high';

function getTodayIST(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

function formatChartDate(dateStr: string): string {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const monthIdx = Number(parts[1]) - 1;
  const day = parts[2];
  const monthShort = SHORT_MONTHS[monthIdx] ?? parts[1];
  return `${day}-${monthShort}`;
}

function countOrderItems(summary: string): number {
  if (!summary) return 0;
  const matches = summary.match(/x(\d+)/g);
  if (!matches) return 0;
  return matches.reduce((sum, m) => sum + Number(m.slice(1)), 0);
}

export default function SalesAnalysis() {
  const todayStr = getTodayIST();
  const currentYear = Number(todayStr.slice(0, 4));
  const currentMonth = Number(todayStr.slice(5, 7));

  const [mode, setMode] = useState<AnalyticsMode>('fy');
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [fyStartMonth, setFyStartMonth] = useState(4);
  const [startDate, setStartDate] = useState(
    `${currentYear}-${String(currentMonth).padStart(2, '0')}-01`
  );
  const [endDate, setEndDate] = useState(todayStr);

  // Orders Preview filters
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('newest');

  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');

  const buildParams = (): AnalyticsParams => {
    if (mode === 'day') return { mode: 'day', date: selectedDate };
    if (mode === 'month') {
      return { mode: 'month', year: selectedYear, month: selectedMonth };
    }
    if (mode === 'range') {
      return { mode: 'range', start_date: startDate, end_date: endDate };
    }
    return { mode: 'fy', year: selectedYear, fy_start_month: fyStartMonth };
  };

  const loadAnalytics = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetchAnalytics(buildParams());
      setData(res);
    } catch (err: any) {
      setError(err.message || 'Failed to load sales analytics');
    } finally {
      setLoading(false);
    }
  };

useEffect(() => {
    loadAnalytics();
    const interval = setInterval(() => {
      apiFetchAnalytics(buildParams())
        .then((res) => setData(res))
        .catch(() => {});
    }, 5000);
    return () => clearInterval(interval);
  }, [mode, selectedDate, selectedMonth, selectedYear, fyStartMonth, startDate, endDate]);

  const handleExportExcel = async () => {
    setExporting(true);
    setError('');
    try {
      await apiDownloadSalesExcel(buildParams());
    } catch (err: any) {
      setError(err.message || 'Failed to download Excel report');
    } finally {
      setExporting(false);
    }
  };

  const filteredOrders = useMemo(() => {
    if (!data) return [];
    const q = searchQuery.trim().toLowerCase();
    const list = data.orders.filter((o) => {
      if (!q) return true;
      return (
        String(o.order_id).includes(q) ||
        `table ${o.table_number}`.includes(q) ||
        o.customer_name.toLowerCase().includes(q) ||
        o.items_summary.toLowerCase().includes(q)
      );
    });

    const sorted = [...list];
    if (sortBy === 'oldest') sorted.sort((a, b) => a.order_id - b.order_id);
    else if (sortBy === 'amount_high') sorted.sort((a, b) => b.total_amount - a.total_amount);
    else if (sortBy === 'amount_low') sorted.sort((a, b) => a.total_amount - b.total_amount);
    else if (sortBy === 'qty_high') {
      sorted.sort((a, b) => countOrderItems(b.items_summary) - countOrderItems(a.items_summary));
    } else {
      sorted.sort((a, b) => b.order_id - a.order_id);
    }
    return sorted;
  }, [data, searchQuery, sortBy]);

  const filteredRevenue = useMemo(
    () => filteredOrders.reduce((sum, o) => sum + o.total_amount, 0),
    [filteredOrders]
  );

  const firstOrderDate = useMemo(() => {
    if (!data || data.orders.length === 0) return null;
    const dates = data.orders.map((o) => o.date).sort();
    return dates[0];
  }, [data]);

  const maxDailyRevenue = Math.max(
    1,
    ...(data?.daily_trend.map((d) => d.revenue) ?? [1])
  );
  const maxItemRevenue = Math.max(
    1,
    ...(data?.best_selling_items.map((i) => i.revenue) ?? [1])
  );
  const maxCategoryRevenue = Math.max(
    1,
    ...(data?.category_revenue.map((c) => c.revenue) ?? [1])
  );

  const yearOptions = Array.from({ length: 5 }, (_, i) => currentYear - i);
  const CHART_MAX_PX = 148;

  return (
    <section className="mt-8 space-y-6">
      {/* Filter Bar */}
      <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-stone-900">
              <BarChart3 className="h-5 w-5 text-amber-700" />
              Sales &amp; Revenue Analysis
            </h2>
            <p className="mt-0.5 text-xs text-stone-500">
              Preview daily, monthly, financial year, or custom date ranges and export a styled Excel report.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={loadAnalytics}
              disabled={loading}
              className="flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-100 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={exporting || loading}
              className="flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
            >
              {exporting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              {exporting ? 'Generating Excel...' : 'Download Excel (.xlsx)'}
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
          ).map((item) => (
            <button
              key={item.id}
              onClick={() => setMode(item.id)}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold transition cursor-pointer ${
                mode === item.id
                  ? 'bg-amber-700 text-white'
                  : 'border border-stone-200 bg-stone-50 text-stone-600 hover:bg-stone-100'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Dynamic Inputs */}
        <div className="mt-4 flex flex-wrap items-end gap-3 border-t border-stone-100 pt-4">
          {mode === 'day' && (
            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                Select Date
              </label>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-900 outline-none focus:border-amber-700"
              />
            </div>
          )}

          {mode === 'month' && (
            <>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                  Month
                </label>
                <select
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(Number(e.target.value))}
                  className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-900 outline-none focus:border-amber-700"
                >
                  {MONTHS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                  Year
                </label>
                <select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(Number(e.target.value))}
                  className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-900 outline-none focus:border-amber-700"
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
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                  Period Cycle
                </label>
                <select
                  value={fyStartMonth}
                  onChange={(e) => setFyStartMonth(Number(e.target.value))}
                  className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-900 outline-none focus:border-amber-700"
                >
                  {FY_START_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                  Starting Year
                </label>
                <select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(Number(e.target.value))}
                  className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-900 outline-none focus:border-amber-700"
                >
                  {yearOptions.map((y) => (
                    <option key={y} value={y}>
                      {fyStartMonth === 1 ? `${y}` : `${y}-${String(y + 1).slice(-2)}`}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}

          {mode === 'range' && (
            <>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                  From Date
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-900 outline-none focus:border-amber-700"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                  To Date
                </label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-900 outline-none focus:border-amber-700"
                />
              </div>
            </>
          )}

          {data && (
            <div className="ml-auto flex items-center gap-1.5 rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
              <Calendar className="h-3.5 w-3.5 text-amber-700" />
              {data.period_label}
            </div>
          )}
        </div>

        {error && (
          <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
            {error}
          </p>
        )}
      </div>

      {/* Loading State */}
      {loading && !data ? (
        <div className="rounded-3xl border border-dashed border-stone-300 bg-white py-16 text-center text-sm text-stone-500">
          Loading sales report...
        </div>
      ) : data ? (
        <>
          {/* KPI Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-stone-200 bg-white p-5">
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-stone-500">
                <IndianRupee className="h-3.5 w-3.5 text-emerald-700" />
                Period Revenue
              </p>
              <p className="mt-2 text-3xl font-extrabold text-emerald-700">
                ₹{data.total_revenue.toLocaleString('en-IN')}
              </p>
            </div>
            <div className="rounded-2xl border border-stone-200 bg-white p-5">
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-stone-500">
                <ShoppingBag className="h-3.5 w-3.5 text-amber-700" />
                Orders Completed
              </p>
              <p className="mt-2 text-3xl font-extrabold text-stone-900">
                {data.total_orders}
              </p>
            </div>
            <div className="rounded-2xl border border-stone-200 bg-white p-5">
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-stone-500">
                <TrendingUp className="h-3.5 w-3.5 text-blue-700" />
                Avg. Order Value
              </p>
              <p className="mt-2 text-3xl font-extrabold text-stone-900">
                ₹{data.average_order_value.toLocaleString('en-IN')}
              </p>
            </div>
          </div>

          {/* Revenue Bar Chart */}
          <div className="rounded-2xl border border-stone-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-stone-900">
                Revenue Trend (IST)
              </h3>
              <span className="text-[11px] font-medium text-stone-400">
                Peak day: ₹{maxDailyRevenue.toLocaleString('en-IN')}
              </span>
            </div>

            {data.daily_trend.length === 0 ? (
              <p className="py-12 text-center text-xs text-stone-500">
                No sales recorded for this period.
              </p>
            ) : (
              <div className="mt-5 overflow-x-auto">
                <div className="relative flex min-w-[360px] gap-3">
                  {/* Y-axis labels */}
                  <div
                    className="flex shrink-0 flex-col justify-between pb-9 text-right text-[10px] font-medium text-stone-400"
                    style={{ height: `${CHART_MAX_PX + 56}px` }}
                  >
                    <span>₹{maxDailyRevenue.toLocaleString('en-IN')}</span>
                    <span>₹{Math.round(maxDailyRevenue / 2).toLocaleString('en-IN')}</span>
                    <span>₹0</span>
                  </div>

                  {/* Chart area */}
                  <div className="relative flex-1">
                    {/* Horizontal dashed gridlines */}
                    <div
                      className="pointer-events-none absolute inset-x-0 top-0 flex flex-col justify-between"
                      style={{ height: `${CHART_MAX_PX + 20}px` }}
                    >
                      <div className="border-t border-dashed border-stone-200" />
                      <div className="border-t border-dashed border-stone-200" />
                      <div className="border-t border-stone-300" />
                    </div>

                    {/* Bars */}
                    <div
                      className="relative flex items-end justify-around gap-4 px-4"
                      style={{ height: `${CHART_MAX_PX + 20}px` }}
                    >
                      {data.daily_trend.map((d) => {
                        const barPx = Math.max(
                          12,
                          Math.round((d.revenue / maxDailyRevenue) * CHART_MAX_PX)
                        );
                        return (
                          <div
                            key={d.date}
                            className="flex flex-1 flex-col items-center justify-end"
                            title={`${formatChartDate(d.date)}: ₹${d.revenue} (${d.orders} orders)`}
                          >
                            <span className="mb-1 text-[11px] font-bold text-stone-800">
                              ₹{d.revenue.toLocaleString('en-IN')}
                            </span>
                            <div
                              className="w-full max-w-[56px] rounded-t-xl bg-gradient-to-t from-amber-700 to-amber-500 shadow-xs transition-all hover:from-amber-800 hover:to-amber-600"
                              style={{ height: `${barPx}px` }}
                            />
                          </div>
                        );
                      })}
                    </div>

                    {/* X-axis labels (DD-MON format, e.g. 19-DEC) */}
                    <div className="mt-2 flex items-center justify-around gap-4 px-4">
                      {data.daily_trend.map((d) => (
                        <div key={d.date} className="flex-1 text-center">
                          <span className="block text-[11px] font-semibold text-stone-700">
                            {formatChartDate(d.date)}
                          </span>
                          <span className="block text-[10px] text-stone-400">
                            {d.orders} ord
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Item Breakdown & Category Sales with Progress Bars */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white">
              <div className="flex items-center gap-2 border-b border-stone-100 px-5 py-3.5">
                <Package className="h-4 w-4 text-amber-700" />
                <h3 className="text-sm font-bold text-stone-900">
                  Best-Selling Items
                </h3>
              </div>
              {data.best_selling_items.length === 0 ? (
                <p className="py-8 text-center text-xs text-stone-500">
                  No item sales in this period.
                </p>
              ) : (
                <div className="divide-y divide-stone-100">
                  {data.best_selling_items.map((item) => {
                    const pct = Math.max(4, Math.round((item.revenue / maxItemRevenue) * 100));
                    return (
                      <div key={item.name} className="px-5 py-3">
                        <div className="flex items-center justify-between text-xs">
                          <div className="min-w-0">
                            <span className="font-semibold text-stone-900">
                              {item.name}
                            </span>
                            <span className="ml-2 text-[10px] text-stone-400">
                              {item.category}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-4">
                            <span className="font-bold text-stone-600">
                              {item.quantity_sold} sold
                            </span>
                            <span className="w-16 text-right font-bold text-emerald-700">
                              ₹{item.revenue.toLocaleString('en-IN')}
                            </span>
                          </div>
                        </div>
                        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-stone-100">
                          <div
                            className="h-full rounded-full bg-amber-600"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white">
              <div className="flex items-center gap-2 border-b border-stone-100 px-5 py-3.5">
                <BarChart3 className="h-4 w-4 text-amber-700" />
                <h3 className="text-sm font-bold text-stone-900">
                  Category Revenue
                </h3>
              </div>
              {data.category_revenue.length === 0 ? (
                <p className="py-8 text-center text-xs text-stone-500">
                  No category sales in this period.
                </p>
              ) : (
                <div className="divide-y divide-stone-100">
                  {data.category_revenue.map((cat) => {
                    const pct = Math.max(4, Math.round((cat.revenue / maxCategoryRevenue) * 100));
                    return (
                      <div key={cat.category} className="px-5 py-3">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-stone-900">
                            {cat.category}
                          </span>
                          <div className="flex shrink-0 items-center gap-4">
                            <span className="font-bold text-stone-600">
                              {cat.quantity_sold} sold
                            </span>
                            <span className="w-16 text-right font-bold text-emerald-700">
                              ₹{cat.revenue.toLocaleString('en-IN')}
                            </span>
                          </div>
                        </div>
                        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-stone-100">
                          <div
                            className="h-full rounded-full bg-emerald-600"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Orders Preview Table */}
          <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white">
            <div className="flex flex-col gap-3 border-b border-stone-100 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h3 className="text-sm font-bold text-stone-900">
                  Orders Preview ({filteredOrders.length}
                  {filteredOrders.length !== data.orders.length
                    ? ` of ${data.orders.length}`
                    : ''}
                  )
                </h3>
                <p className="text-[11px] text-stone-500">
                  Showing total:{' '}
                  <span className="font-bold text-emerald-700">
                    ₹{filteredRevenue.toLocaleString('en-IN')}
                  </span>
                  {firstOrderDate && (
                    <>
                      {' '}• First order date:{' '}
                      <span className="font-semibold text-stone-700">
                        {firstOrderDate}
                      </span>
                    </>
                  )}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search table, guest, item..."
                    className="w-52 rounded-xl border border-stone-200 bg-stone-50 py-1.5 pl-8 pr-3 text-xs text-stone-900 outline-none focus:border-amber-700 focus:bg-white"
                  />
                </div>

                <div className="relative flex items-center">
                  <ArrowUpDown className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-stone-400" />
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortOption)}
                    className="rounded-xl border border-stone-200 bg-white py-1.5 pl-8 pr-3 text-xs font-semibold text-stone-700 outline-none focus:border-amber-700"
                  >
                    <option value="newest">Newest First</option>
                    <option value="oldest">Oldest First</option>
                    <option value="amount_high">Highest Amount</option>
                    <option value="amount_low">Lowest Amount</option>
                    <option value="qty_high">Most Items</option>
                  </select>
                </div>
              </div>
            </div>

            {filteredOrders.length === 0 ? (
              <p className="py-10 text-center text-xs text-stone-500">
                No orders match your search.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-stone-50 text-[11px] font-semibold uppercase text-stone-500">
                    <tr>
                      <th className="px-4 py-2.5">#</th>
                      <th className="px-4 py-2.5">Date &amp; Time</th>
                      <th className="px-4 py-2.5">Table</th>
                      <th className="px-4 py-2.5">Customer</th>
                      <th className="px-4 py-2.5">Items</th>
                      <th className="px-4 py-2.5 text-center">Qty</th>
                      <th className="px-4 py-2.5 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {filteredOrders.map((o) => {
                      const itemCount = countOrderItems(o.items_summary);
                      return (
                        <tr key={o.order_id} className="hover:bg-amber-50/40">
                          <td className="px-4 py-3 font-mono font-bold text-stone-700">
                            #{o.order_id}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-stone-600">
                            {o.date}{' '}
                            <span className="text-stone-400">{o.time}</span>
                          </td>
                          <td className="px-4 py-3 font-semibold text-amber-800">
                            Table {o.table_number}
                          </td>
                          <td className="px-4 py-3 font-medium text-stone-800">
                            {o.customer_name}
                          </td>
                          <td
                            className="max-w-xs truncate px-4 py-3 text-stone-600"
                            title={o.items_summary}
                          >
                            {o.items_summary}
                          </td>
                          <td className="px-4 py-3 text-center">
                            <span className="inline-flex rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[10px] font-bold text-amber-800">
                              {itemCount} {itemCount === 1 ? 'item' : 'items'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right font-bold text-emerald-700">
                            ₹{o.total_amount.toLocaleString('en-IN')}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : null}
    </section>
  );
}