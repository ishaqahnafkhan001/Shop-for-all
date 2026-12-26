import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import {
    AlertTriangle,
    Bell,
    Building2,
    CreditCard,
    RefreshCw,
    ShieldCheck,
    Store,
    WalletCards
} from 'lucide-react';
import API from '../../api/api';
import { useAuth } from '../../context/AuthContext.jsx';
import { hasPlatformPermission } from '../../utils/platformAccess.js';
import { EmptyState, PaginationControls, SectionCard, StatusBadge } from './SuperAdminComponents.jsx';
import usePlatformQuery from './usePlatformQuery.js';

const formatMoney = value => `৳${Number(value || 0).toLocaleString()}`;
const label = value => String(value || 'unknown')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, character => character.toUpperCase());

const MetricCard = ({ label: cardLabel, value, help }) => (
    <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <p className="text-sm font-semibold text-slate-500">{cardLabel}</p>
        <p className="mt-1 text-2xl font-black text-slate-950">{value}</p>
        {help && <p className="mt-1 text-xs text-slate-400">{help}</p>}
    </article>
);

const PlatformInbox = () => {
    const [params, setParams] = useState({ page: 1, limit: 6 });
    const { response: inbox, loading, refresh } = usePlatformQuery('/super-admin/notifications', params);
    const [saving, setSaving] = useState(false);
    const unreadCount = inbox?.unreadCount;

    const markAllRead = async () => {
        setSaving(true);
        try {
            await API.patch('/super-admin/notifications/read-all');
            refresh();
        } catch {
            toast.error('Notifications could not be updated');
        } finally {
            setSaving(false);
        }
    };

    return (
        <SectionCard
            title={`Notifications${unreadCount ? ` (${unreadCount} unread)` : ''}`}
            icon={Bell}
            actions={unreadCount > 0 && (
                <button type="button" disabled={saving} onClick={markAllRead} className="min-h-10 rounded-xl border border-slate-200 px-3 text-xs font-bold text-slate-700 hover:bg-slate-50">
                    Mark all read
                </button>
            )}
        >
            {loading ? <EmptyState message="Loading notifications…" /> : !inbox ? (
                <p role="alert" className="p-5 text-sm text-rose-700">Could not load notifications. Use Refresh to retry.</p>
            ) : (
                <>
                    <div className="divide-y divide-slate-100">
                        {inbox.data.length === 0 ? (
                            <EmptyState message="No platform notifications." />
                        ) : inbox.data.map(item => (
                            <article key={item._id} className={`px-5 py-4 ${item.readAt ? '' : 'bg-indigo-50/40'}`}>
                                <div className="flex flex-wrap items-center gap-2">
                                    <h3 className="font-bold text-slate-950">{item.title}</h3>
                                    <StatusBadge value={item.severity || 'info'} />
                                </div>
                                <p className="mt-1 text-sm text-slate-500">{item.message}</p>
                            </article>
                        ))}
                    </div>
                    <PaginationControls pagination={inbox.pagination} onPageChange={page => setParams({ ...params, page })} />
                </>
            )}
        </SectionCard>
    );
};

const SuperAdminPanel = () => {
    const { user } = useAuth();
    const { response, loading, refresh, revision } = usePlatformQuery('/super-admin/overview');
    const overview = response?.data;
    const hasBilling = hasPlatformPermission(user, 'billing.read');
    const hasInbox = user?.role === 'SuperAdmin';

    const workspaces = useMemo(() => ([
        {
            label: 'Shops',
            description: 'Vendor status and effective plan access',
            path: '/super-admin/shops',
            icon: Store,
            permission: 'platform.shops.read'
        },
        {
            label: 'Subscriptions',
            description: 'Lifecycle actions and trial monitoring',
            path: '/super-admin/subscriptions',
            icon: CreditCard,
            permission: 'billing.read'
        },
        {
            label: 'Payment reviews',
            description: 'Approve or reject submitted payments',
            path: '/super-admin/payments',
            icon: WalletCards,
            permission: 'billing.read'
        },
        {
            label: 'Verification',
            description: 'Identity and compliance review queue',
            path: '/super-admin/vendor-verifications',
            icon: ShieldCheck,
            permission: 'compliance.verification.read'
        },
        {
            label: 'Platform alerts',
            description: 'Jobs, reconciliation, billing, and risk',
            path: '/super-admin/alerts',
            icon: AlertTriangle,
            permission: 'platform.alerts.view'
        },
        {
            label: 'Reports',
            description: 'Bounded commercial and operational totals',
            path: '/super-admin/reports',
            icon: Building2,
            permission: 'platform.reports.view'
        }
    ].filter(item => hasPlatformPermission(user, item.permission))), [user]);

    const priorityAlerts = overview?.alerts || {};
    const alertRows = [
        ['Pending verification', priorityAlerts.pendingVerifications, '/super-admin/vendor-verifications?status=pending'],
        ['Expired verification deadlines', priorityAlerts.expiredVerifications, '/super-admin/vendor-verifications?expired=true'],
        ['Open risk reports', priorityAlerts.openAbuseReports, '/super-admin/risk?status=Open'],
        ['Suspended shops', priorityAlerts.suspendedShops, '/super-admin/shops?status=Suspended'],
        ['Failed order payments', priorityAlerts.failedPayments, '/super-admin/billing?tab=failed-payments'],
        ['Domains awaiting review', priorityAlerts.pendingDomains, '/super-admin/domains?status=pending']
    ].filter(([, value]) => Number(value) > 0);

    return (
        <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6 lg:p-8">
            <header className="admin-hero flex flex-col gap-4 p-6 sm:p-8 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Platform Overview</h1>
                    <p className="mt-2 text-sm leading-6 text-indigo-100">
                        Monitor shop activity, platform health and decisions that need your attention.
                    </p>
                </div>
                <button
                    type="button"
                    onClick={refresh}
                    disabled={loading}
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-bold text-slate-700 disabled:opacity-60"
                >
                    <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                    Refresh
                </button>
            </header>

            {loading ? <p role="status">Loading platform overview…</p> : !overview ? (
                <p role="alert" className="rounded-xl bg-rose-50 p-4 text-rose-800">Could not load the platform overview or priority alerts. Use Refresh to retry.</p>
            ) : (
                <div className={`grid gap-4 sm:grid-cols-2 ${hasBilling ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
                    <MetricCard label="Total shops" value={overview.shops} />
                    <MetricCard label="Active shops" value={overview.activeShops} />
                    <MetricCard label="Booked order value" value={overview.bookedOrderValue == null ? "Review required" : formatMoney(overview.bookedOrderValue)} help="Last 30 Dhaka calendar days" />
                    {hasBilling && <MetricCard label="Net subscription receipts" value={overview.subscriptionRevenue == null ? "Review required" : formatMoney(overview.subscriptionRevenue)} help="Receipts less refunds over 30 days" />}
                </div>
            )}

            {workspaces.length > 0 && (
                <section aria-labelledby="workspace-heading">
                    <h2 id="workspace-heading" className="mb-3 text-sm font-black uppercase tracking-wide text-slate-500">Workspaces</h2>
                    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                        {workspaces.map(item => {
                            const Icon = item.icon;
                            return (
                                <Link
                                    key={item.path}
                                    to={item.path}
                                    className="group flex min-h-24 items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-indigo-200 hover:bg-indigo-50"
                                >
                                    <span className="rounded-lg bg-slate-100 p-2.5 text-slate-600 group-hover:bg-white group-hover:text-indigo-700">
                                        <Icon className="h-5 w-5" />
                                    </span>
                                    <span>
                                        <span className="block font-black text-slate-950">{item.label}</span>
                                        <span className="mt-0.5 block text-xs text-slate-500">{item.description}</span>
                                    </span>
                                </Link>
                            );
                        })}
                    </div>
                </section>
            )}

            <div className={`grid gap-6 ${hasInbox && overview ? 'xl:grid-cols-2' : ''}`}>
                {!loading && overview && <SectionCard title="Priority alerts" icon={AlertTriangle}>
                    {alertRows.length === 0 ? (
                        <EmptyState message="No urgent platform alerts right now." />
                    ) : (
                        <div className="divide-y divide-slate-100">
                            {alertRows.map(([alertLabel, value, path]) => (
                                <Link key={alertLabel} to={path} className="flex items-center justify-between gap-3 px-5 py-4 hover:bg-slate-50">
                                    <span className="text-sm font-semibold text-slate-700">{alertLabel}</span>
                                    <span className="rounded-full bg-amber-50 px-2.5 py-1 text-sm font-black text-amber-800">{value}</span>
                                </Link>
                            ))}
                        </div>
                    )}
                </SectionCard>}
                {hasInbox && <PlatformInbox key={revision} />}
            </div>

            {!loading && overview && <div className={`grid gap-6 ${hasBilling ? 'lg:grid-cols-2' : ''}`}>
                {hasBilling && <SectionCard title="Subscriptions by plan" icon={CreditCard}>
                    <dl className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-4">
                        {Object.entries(overview.subscriptionsByPlan || {}).map(([plan, count]) => (
                            <div key={plan} className="rounded-xl bg-slate-50 p-3">
                                <dt className="text-xs font-bold uppercase text-slate-500">{label(plan)}</dt>
                                <dd className="mt-1 text-xl font-black">{count}</dd>
                            </div>
                        ))}
                    </dl>
                </SectionCard>}
                <SectionCard title="Recent governance activity" icon={ShieldCheck}>
                    <div className="divide-y divide-slate-100">
                        {(overview.recentAudit || []).length === 0 ? (
                            <EmptyState message="No governance activity recorded yet." />
                        ) : overview.recentAudit.map(event => (
                            <article key={event._id} className="px-5 py-4">
                                <div className="flex flex-wrap items-center gap-2">
                                    <h3 className="font-bold text-slate-950">{event.message || label(event.action)}</h3>
                                    <StatusBadge value={event.severity || 'info'} />
                                </div>
                                <p className="mt-1 text-xs text-slate-500">
                                    {event.actorName || event.actorRole || 'System'} · {event.createdAt ? new Date(event.createdAt).toLocaleString() : '-'}
                                </p>
                            </article>
                        ))}
                    </div>
                </SectionCard>
            </div>}
        </div>
    );
};

export default SuperAdminPanel;
