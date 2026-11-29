import { ReportHeader, ChartPanel, RankedBars, InventoryMovementChart } from '../../components/dashboard/ReportVisuals.jsx';
import useReportPeriod from '../../hooks/useReportPeriod.js';
import ReportPeriod from '../../components/dashboard/ReportPeriod.jsx';
import ReportComparison from '../../components/dashboard/ReportComparison.jsx';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  DollarSign, Package, ShoppingCart, TrendingUp, AlertTriangle,
  BarChart2, ArrowUpDown, SlidersHorizontal, ChevronRight, Megaphone
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import API from '../../api/api';
import { useAuth } from '../../context/AuthContext';
import VendorOnboardingChecklist from '../../components/dashboard/VendorOnboardingChecklist.jsx';
import { AdminErrorState, AdminLoadingState } from '../../components/ui/AdminState.jsx';
import PageRefreshButton from '../../components/ui/PageRefreshButton.jsx';
import BillingAlert from '../../components/dashboard/BillingAlert.jsx';
import TrustedBadgeStatusCard from '../../components/dashboard/TrustedBadgeStatusCard.jsx';
import SubscriptionUsageBanner from '../../components/dashboard/SubscriptionUsageBanner.jsx';
import BeginnerGrowthCard from '../../components/dashboard/BeginnerGrowthCard.jsx';
import { hasStaffPermission } from '../../utils/staffPermissions.js';
import { hasFeature } from '../../utils/featureAccess.js';

const DashboardRevenueChart = lazy(() => import('./components/DashboardRevenueChart.jsx'));

const Overview = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const requestRef = useRef(null);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({});
  const { period, setPeriod } = useReportPeriod();
  const [comparison, setComparison] = useState(null);
  const [reportMeta, setReportMeta] = useState(null);
  const [revenue, setRevenue] = useState({});
  const [movement, setMovement] = useState([]);
  const [recentMovements, setRecentMovements] = useState([]);
  const [adjustments, setAdjustments] = useState([]);
  const [topProducts, setTopProducts] = useState([]);
  const [lowStock, setLowStock] = useState([]);
  const [capabilities, setCapabilities] = useState({
    topProducts: true,
    lowStockAlerts: true,
    revenueTrends: true,
    recentActivity: true
  });
  const [announcements, setAnnouncements] = useState([]);
  const [overviewError, setOverviewError] = useState('');
  const canViewPlatformAnnouncements = user?.role === 'VendorAdmin' || user?.role === 'VendorStaff';

  useEffect(() => {
    if (!canViewPlatformAnnouncements) return;

    let cancelled = false;

    const fetchAnnouncements = async () => {
      try {
        const announcementRes = await API.get('/admin/announcements');
        if (!cancelled) setAnnouncements(announcementRes.data.data || []);
      } catch {
        if (!cancelled) setAnnouncements([]);
      }
    };

    fetchAnnouncements();

    return () => {
      cancelled = true;
    };
  }, [canViewPlatformAnnouncements]);

  const fetchData = useCallback(async () => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setLoading(true);
    setOverviewError('');
    try {
      const overviewRes = await API.get('/admin/dashboard-overview', { params: period, signal: controller.signal });
      if (controller.signal.aborted) return;
      const overviewData = overviewRes.data.data || {};

      setStats(overviewData.stats || {});
      setReportMeta(overviewData.meta || null);
      setComparison(overviewData.comparison || null);
      setRevenue(overviewData.revenue || {});
      setMovement(overviewData.movement || []);
      setRecentMovements(overviewData.recentMovements || []);
      setAdjustments(overviewData.adjustments || []);
      setTopProducts(overviewData.topProducts || []);
      setLowStock(overviewData.lowStock || []);
      setCapabilities(previous => ({ ...previous, ...(overviewData.capabilities || {}) }));

    } catch {
      if (controller.signal.aborted) return;
      setOverviewError('Dashboard load failed. Please retry in a moment.');
      toast.error("Dashboard load failed");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [period]);

	useEffect(() => {
	    const timer = window.setTimeout(fetchData, 0);
      return () => { window.clearTimeout(timer); requestRef.current?.abort(); };
  }, [fetchData, user?.role]);

  const chartData = useMemo(() => (revenue?.monthlyData || []).map(item => {
    const d = new Date(item.year, item.month - 1);
    return {
      name: d.toLocaleString('default', { month: 'short', year: 'numeric' }),
      Revenue: item.revenue,
      Profit: item.profit
    };
  }), [revenue?.monthlyData]);

  const hasDashboardData = Object.keys(stats || {}).length > 0
      || Object.keys(revenue || {}).length > 0
      || movement.length > 0
      || recentMovements.length > 0
      || topProducts.length > 0
      || lowStock.length > 0;

  if (loading) {
    return (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <AdminLoadingState
              title="Loading your dashboard"
              description="We are checking sales, orders, stock alerts, and seller setup progress."
          />
        </div>
    );
  }

  if (overviewError) return <div className="space-y-4 p-4"><ReportPeriod key={JSON.stringify(period)} period={period} onChange={setPeriod} label="Sales period" /><AdminErrorState title="Dashboard unavailable" description={overviewError} action={<button type="button" onClick={fetchData} className="rounded bg-rose-700 px-4 py-2 text-white">Retry</button>} /></div>;

  const overview = revenue?.overview || {};
  const goToTopProducts = () => {
    navigate(hasFeature(user, 'growthCenter') ? `/dashboard/growth?focus=top-products&${new URLSearchParams(period)}` : '/dashboard/products');
  };

  const statCards = [
    { title: 'Net product sales', value: `৳ ${overview.totalRevenue?.toLocaleString() || 0}`, icon: DollarSign, color: 'text-indigo-700', bg: 'bg-indigo-100' },
    capabilities.revenueTrends
      ? { title: 'Product gross profit', value: overview.netProfit === null ? "Unavailable" : `৳ ${overview.netProfit?.toLocaleString() || 0}`, icon: TrendingUp, color: 'text-emerald-600', bg: 'bg-emerald-50' }
      : { title: 'Products', value: stats?.totalProducts || 0, icon: Package, color: 'text-emerald-600', bg: 'bg-emerald-50' },
    { title: 'Items Sold',    value: overview.totalItemsSold || 0,                         icon: Package,    color: 'text-slate-700', bg: 'bg-slate-100' },
    { title: 'Active orders · Current', value: stats?.activeOrders || 0,                             icon: ShoppingCart, color: 'text-amber-600', bg: 'bg-amber-50' }
  ];

  return (
      <div className="report-workspace max-w-7xl mx-auto space-y-6 px-4 sm:px-6 lg:px-8 pt-3 pb-12 min-h-screen">

        <ReportHeader eyebrow="Seller workspace" title="Dashboard overview" description="Track sales, check stock and follow up on orders.">
          {hasStaffPermission(user, 'orders') && (
            <Link to="/dashboard/orders" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--admin-lime)] px-4 text-sm font-bold text-slate-950 hover:bg-[#edfca7]">
              View orders <ChevronRight size={16} aria-hidden="true" />
            </Link>
          )}
          <PageRefreshButton onClick={fetchData} loading={loading && hasDashboardData} label="Refresh overview" className="sm:w-auto" />
        </ReportHeader>

        {loading && hasDashboardData && (
          <div className="rounded-xl border border-indigo-100 bg-indigo-50 px-4 py-2 text-sm font-medium text-indigo-700">
            Refreshing dashboard...
          </div>
        )}

        {canViewPlatformAnnouncements && announcements.length > 0 && (
          <div className="rounded-2xl border border-indigo-100 bg-white shadow-sm">
            <div className="flex items-center gap-2 border-b border-indigo-50 px-5 py-4">
              <span className="rounded-xl bg-indigo-50 p-2 text-indigo-600">
                <Megaphone size={18} />
              </span>
              <div>
                <h2 className="text-sm font-bold text-gray-900">Platform announcements</h2>
                <p className="text-xs text-gray-500">Important messages from the Super Admin team.</p>
              </div>
            </div>
            <div className="divide-y divide-gray-100">
              {announcements.map(item => {
                const tone = item.severity === 'Critical'
                  ? 'bg-rose-50 text-rose-700 border-rose-100'
                  : item.severity === 'Warning'
                    ? 'bg-amber-50 text-amber-700 border-amber-100'
                    : 'bg-indigo-50 text-indigo-700 border-indigo-100';

                return (
                  <div key={item._id} className="px-5 py-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-bold text-gray-950">{item.title}</h3>
                      <span className={`rounded-full border px-2.5 py-1 text-xs font-bold ${tone}`}>{item.severity}</span>
                    </div>
                    <p className="mt-1 text-sm leading-6 text-gray-600">{item.message}</p>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {user?.role === 'VendorAdmin' && <VendorOnboardingChecklist />}
        {user?.role === 'VendorAdmin' && <BillingAlert />}
        {user?.role === 'VendorAdmin' && <SubscriptionUsageBanner />}
        {user?.role === 'VendorAdmin' && <BeginnerGrowthCard user={user} stats={stats} />}
        {user?.role === 'VendorAdmin' && hasFeature(user, 'trustSystem') && <TrustedBadgeStatusCard />}
        {overviewError && (
          <AdminErrorState
            title="Dashboard data could not load"
            description={overviewError}
            action={(
              <button
                type="button"
                onClick={fetchData}
                className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-bold text-white hover:bg-rose-700"
              >
                Retry
              </button>
            )}
          />
        )}

        {/* STAT CARDS - Custom Inline Styling for Modern Look */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {statCards.map((s, i) => (
              <div
                  key={i}
                  className="report-metric bg-white rounded-2xl p-5 border border-gray-100"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-gray-500">{s.title}</p>
                    <h3 className="text-2xl font-bold text-gray-900 mt-2 tracking-tight">{s.value}</h3>
                  </div>
                  <div className={`p-3 rounded-xl ${s.bg} transition-colors duration-300`}>
                    <s.icon size={24} className={s.color} strokeWidth={2} />
                  </div>
                </div>
              </div>
          ))}
        </div>

        <div className="space-y-2 text-sm">
          <ReportPeriod key={JSON.stringify(period)} period={period} onChange={setPeriod} label="Sales period" />
          <p className="text-xs text-slate-500">Asia/Dhaka · Current-day totals are partial. Product gross profit excludes delivery, payment, advertising and operating expenses. Stock and active orders are current.</p>
          {(reportMeta?.warnings || []).map(warning => <p key={warning} className="rounded border border-amber-200 bg-amber-50 p-3 text-amber-900">{warning}</p>)}
        </div>
        <ReportComparison comparison={comparison} />
        {/* MAIN GRID: Chart (2/3) + Side Panel (1/3) */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

          {/* CHART SECTION */}
          {capabilities.revenueTrends && (
          <div className="bg-white rounded-2xl p-6 border border-gray-100 shadow-sm lg:col-span-2 flex flex-col hover:shadow-md transition-shadow duration-300">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-lg font-bold text-gray-800">Financial Performance</h2>
            </div>

            {chartData.length > 0 ? (
                <div className="h-[350px] w-full flex-grow">
                  <Suspense fallback={<div className="h-full w-full animate-pulse rounded-xl bg-slate-100" />}>
                    <DashboardRevenueChart data={chartData} />
                  </Suspense>
                </div>
            ) : (
                <div className="flex-grow flex flex-col items-center justify-center text-gray-400 py-20">
                  <BarChart2 size={48} className="mb-4 text-gray-200" strokeWidth={1.5} />
                  <p>No delivered orders yet. Revenue and profit trends appear after orders are delivered.</p>
                </div>
            )}
          </div>
          )}

          {/* SIDE PANEL */}
          <div className={`flex flex-col gap-6 ${capabilities.revenueTrends ? '' : 'lg:col-span-3'}`}>

            {/* Low Stock */}
            {capabilities.lowStockAlerts && (
            <div className="bg-white rounded-2xl p-6 border border-gray-100 shadow-sm hover:shadow-md transition-shadow duration-300">
              <h2 className="text-sm font-bold text-gray-800 mb-4 flex items-center gap-2 uppercase tracking-wider">
                <div className="p-1.5 bg-red-50 rounded-lg">
                  <AlertTriangle size={16} className="text-red-500" />
                </div>
                Low Stock Alerts · Current
              </h2>
              <div className="space-y-1">
                {lowStock.length > 0 ? (
                    lowStock.slice(0, 5).map((p, i) => (
                        <div key={`${p.productId || p.title}-${p.variantId || i}`} className="group flex justify-between items-center gap-3 text-sm p-2 -mx-2 rounded-lg hover:bg-gray-50 transition-colors cursor-pointer">
                          <div className="min-w-0">
                            <span className="block text-gray-700 font-medium truncate group-hover:text-indigo-600 transition-colors">{p.productTitle || p.title}</span>
                            <span className="block text-xs text-gray-400 truncate">{p.variantLabel || 'Default variant'} / alert at {p.threshold ?? 5}</span>
                          </div>
                          <span className="bg-red-100 text-red-700 py-0.5 px-2 rounded-full text-xs font-bold flex-shrink-0">
                            {p.stock ?? p.currentStock ?? 0} left
                          </span>
                        </div>
                    ))
                ) : (
                    <div className="text-center py-4 bg-gray-50 rounded-lg text-sm text-gray-500">No products are below their low-stock alert level.</div>
                )}
              </div>
            </div>
            )}

            {/* Stock Movement */}
            <div className="bg-white rounded-2xl p-6 border border-gray-100 shadow-sm hover:shadow-md transition-shadow duration-300">
              <h2 className="text-sm font-bold text-gray-800 mb-4 flex items-center gap-2 uppercase tracking-wider">
                <div className="p-1.5 bg-indigo-50 rounded-lg">
                  <ArrowUpDown size={16} className="text-indigo-600" />
                </div>
                Recent Movements
              </h2>
              <div className="space-y-1">
                {recentMovements.length > 0 ? (
                    recentMovements.slice(0, 5).map((m, i) => (
                        <div key={`${m.timestamp || i}-${m.variantId || ''}`} className="rounded-lg p-2 -mx-2 hover:bg-gray-50 transition-colors">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="truncate text-sm font-bold text-gray-700">{m.title}</p>
                              <p className="mt-0.5 line-clamp-2 text-xs leading-5 text-gray-500">{m.message}</p>
                              {m.orderShortId && <p className="mt-0.5 text-[11px] font-bold text-indigo-600">{m.orderShortId}</p>}
                            </div>
                            <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${m.severity === 'warning' ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-600'}`}>
                              {m.change > 0 ? '+' : ''}{m.change}
                            </span>
                          </div>
                        </div>
                    ))
                ) : movement.length > 0 ? (
                    movement.slice(0, 5).map((m, i) => (
                        <div key={i} className="flex justify-between items-center text-sm p-2 -mx-2 rounded-lg hover:bg-gray-50 transition-colors">
                          <span className="text-gray-500 text-xs font-medium">{m.date}</span>
                          <div className="flex items-center bg-gray-50 px-2 py-1 rounded-md">
                            <span className="text-emerald-600 font-bold">+{m.stockIn}</span>
                            <span className="text-gray-300 mx-2">/</span>
                            <span className="text-rose-500 font-bold">-{Math.abs(m.stockOut || 0)}</span>
                          </div>
                        </div>
                    ))
                ) : (
                    <div className="text-center py-4 bg-gray-50 rounded-lg text-sm text-gray-500">Stock movement appears after orders, returns, or manual updates.</div>
                )}
              </div>
            </div>

            {/* Stock Adjustments */}
            <div className="bg-white rounded-2xl p-6 border border-gray-100 shadow-sm hover:shadow-md transition-shadow duration-300">
              <h2 className="text-sm font-bold text-gray-800 mb-4 flex items-center gap-2 uppercase tracking-wider">
                <div className="p-1.5 bg-purple-50 rounded-lg">
                  <SlidersHorizontal size={16} className="text-purple-600" />
                </div>
                Adjustments
              </h2>
              <div className="space-y-1">
                {adjustments.length > 0 ? (
                    adjustments.slice(0, 5).map((a, i) => (
                        <div key={i} className="flex justify-between items-center text-sm p-2 -mx-2 rounded-lg hover:bg-gray-50 transition-colors cursor-pointer group">
                          <span className="text-gray-700 font-medium truncate pr-2 group-hover:text-purple-600">{a.title}</span>
                          <span className={`px-2 py-1 rounded-md text-xs font-bold flex-shrink-0 ${a.totalAdjustment >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
                      {a.totalAdjustment > 0 ? '+' : ''}{a.totalAdjustment}
                    </span>
                        </div>
                    ))
                ) : (
                    <div className="text-center py-4 bg-gray-50 rounded-lg text-sm text-gray-500">Manual stock changes will appear here after you adjust inventory.</div>
                )}
              </div>
            </div>

          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <ChartPanel title="Inventory movement" description="Units added and removed on the latest 7 active dates within the last 30 days. Independent of the sales period.">
            <InventoryMovementChart data={movement} />
          </ChartPanel>
          {capabilities.topProducts && <ChartPanel title="Product leaders" description="Top products by delivered units in the selected sales period.">
            <RankedBars items={topProducts.slice(0, 5).map(product => ({ label: product.title, value: product.totalSold }))} unit="sold" empty="Your product ranking will appear after delivered sales are recorded." />
          </ChartPanel>}
        </div>

        {/* TOP PRODUCTS TABLE */}
        {capabilities.topProducts && topProducts.length > 0 && (
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden hover:shadow-md transition-shadow duration-300">
              <div className="p-6 border-b border-gray-100 flex justify-between items-center">
                <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                  <div className="p-1.5 bg-amber-50 rounded-lg">
                    <BarChart2 size={18} className="text-amber-500" />
                  </div>
                  Top Selling Products
                </h2>
                <button onClick={goToTopProducts} className="text-sm text-blue-600 font-medium hover:text-blue-700 flex items-center gap-1 transition-colors">
                  View All <ChevronRight size={16} />
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-gray-50/50 text-gray-500 text-xs uppercase tracking-wider">
                  <tr>
                    <th className="py-4 px-6 font-semibold">Product Name</th>
                    <th className="py-4 px-6 font-semibold text-right">Avg. delivered price</th>
                    <th className="py-4 px-6 font-semibold text-right">Total Units Sold</th>
                  </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                  {topProducts.map((p, i) => (
                      <tr key={i} className="hover:bg-blue-50/30 transition-colors duration-200 group">
                        <td className="py-4 px-6 font-medium text-gray-900 group-hover:text-blue-600 transition-colors">
                          {p.title}
                        </td>
                        <td className="py-4 px-6 text-right text-gray-500 font-medium">
                          ৳{p.price.toLocaleString()}
                        </td>
                        <td className="py-4 px-6 text-right">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-100 text-blue-800">
                        {p.totalSold} sold
                      </span>
                        </td>
                      </tr>
                  ))}
                  </tbody>
                </table>
              </div>
            </div>
        )}

      </div>
  );
};

export default Overview;
