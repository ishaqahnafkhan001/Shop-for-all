import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import { ArrowLeft, BadgeCheck, Building2, ClipboardList, Flag, Globe, ShieldAlert, ShieldCheck } from 'lucide-react';
import API from '../../api/api';
import { useAuth } from '../../context/AuthContext.jsx';
import { hasPlatformPermission } from '../../utils/platformAccess.js';
import { EmptyState, ReasonModal, SectionCard, StatusBadge } from './SuperAdminComponents.jsx';

const ShopDetail = () => {
    const { shopId } = useParams();
    return <ShopWorkspace key={shopId} shopId={shopId} />;
};

const LoadError = ({ children, onRetry }) => (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
        <p>{children}</p>
        <button type="button" onClick={onRetry} className="min-h-10 rounded-lg border border-rose-200 bg-white px-3 font-bold hover:bg-rose-100">
            Try again
        </button>
    </div>
);

const ShopWorkspace = ({ shopId }) => {
    const { user } = useAuth();
    const canChangeStatus = hasPlatformPermission(user, 'platform.shops.suspend');
    const canSeeBilling = hasPlatformPermission(user, 'billing.read');
    const canChangePlan = hasPlatformPermission(user, 'billing.subscriptions.modify');
    const canManage = hasPlatformPermission(user, 'platform.shops.manage');
    const [detail, setDetail] = useState(null);
    const [loading, setLoading] = useState(true);
    const [unavailable, setUnavailable] = useState(false);
    const [reasonModal, setReasonModal] = useState(null);
    const [reason, setReason] = useState('');
    const [actionLoading, setActionLoading] = useState(false);
    const [registry, setRegistry] = useState(null);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const [detailResult, plansResult] = await Promise.allSettled([
                API.get(`/super-admin/shops/${shopId}`),
                canSeeBilling ? API.get('/super-admin/plans') : null
            ]);
            if (detailResult.status === 'rejected') throw detailResult.reason;
            const result = detailResult.value.data;
            if (!result?.success || !result.data?.shop) throw new Error('Invalid shop response');
            setDetail(result.data);
            setUnavailable(false);
            const plans = plansResult.status === 'fulfilled' && plansResult.value?.data;
            const next = plans?.success && plans.registry;
            setRegistry(Array.isArray(next?.plans) && next.plans.length && Array.isArray(next.features) ? next : null);
        } catch (error) {
            setDetail(null);
            setRegistry(null);
            setUnavailable(error.response?.status !== 404);
        } finally {
            setLoading(false);
        }
    }, [shopId, canSeeBilling]);

    useEffect(() => {
        const timer = window.setTimeout(load, 0);
        return () => window.clearTimeout(timer);
    }, [load]);

    const openReasonModal = (config) => {
        setReason('');
        setReasonModal(config);
    };

    const runAction = async (action, message, actionReason = '') => {
        if (actionLoading) return;
        setActionLoading(true);
        try {
            await action(actionReason);
            setReasonModal(null);
            setReason('');
            await load();
        } catch (err) {
            toast.error(err.response?.data?.error || message || 'Action failed');
        } finally {
            setActionLoading(false);
        }
    };

    const confirmReasonAction = () => {
        if (!reasonModal || !reason.trim()) return;
        return runAction(reasonModal.onConfirm, reasonModal.error, reason.trim());
    };

    const updateStatus = async (status) => {
        const run = async (actionReason = '') => {
            await API.patch(`/super-admin/shops/${shopId}/status`, { status, reason: actionReason });
            toast.success(`Shop marked ${status}`);
        };

        if (status === 'Suspended') {
            openReasonModal({
                title: 'Suspend shop',
                warning: 'This blocks the public storefront. Give a clear manual suspension reason.',
                confirmLabel: 'Suspend shop',
                onConfirm: run,
                error: 'Failed to suspend shop'
            });
            return;
        }

        await runAction(run, 'Failed to update shop status');
    };

    const updatePlan = (planName) => {
        const selectedPlan = registry.plans.find(plan => plan.key === planName);
        openReasonModal({
            title: `Change plan to ${selectedPlan?.name || planName}`,
            warning: 'This immediately changes subscription capabilities and may reconcile plan-restricted resources. Billing dates are preserved.',
            confirmLabel: 'Change plan',
            error: 'Failed to update plan',
            onConfirm: async (actionReason) => {
                await API.patch(`/super-admin/shops/${shopId}/plan`, {
                    plan: { name: planName, slug: planName },
                    reason: actionReason
                });
                toast.success('Plan updated');
            }
        });
    };

    const toggleFeature = async (key) => {
        const entitlement = detail?.shop?.featureEntitlements?.[key];
        if (!entitlement?.planAllowed) {
            toast.error('This feature is excluded by the current plan and cannot be enabled with a shop override.');
            return;
        }
        const nextValue = entitlement.shopOverride === false;
        const run = async (actionReason = '') => {
            await API.patch(`/super-admin/shops/${shopId}/feature-flags`, {
                featureFlags: { [key]: nextValue },
                reason: actionReason
            });
            toast.success('Feature flag updated');
        };

        if (entitlement.requiresDisableReason && nextValue === false) {
            openReasonModal({
                title: 'Disable critical feature',
                warning: `Disabling ${key} can affect the vendor's operations. Add a governance reason.`,
                confirmLabel: 'Disable feature',
                onConfirm: run,
                error: 'Failed to update feature'
            });
            return;
        }

        await runAction(run, 'Failed to update feature');
    };

    if (loading) {
        return <div className="mx-auto max-w-7xl p-6 text-sm text-slate-500">Loading shop detail...</div>;
    }

    if (!detail?.shop) {
        return (
            <div className="mx-auto max-w-7xl space-y-4 p-6">
                <Link to="/super-admin/shops" className="inline-flex items-center gap-2 text-sm font-bold text-indigo-700">
                    <ArrowLeft className="h-4 w-4" />
                    Back to shops
                </Link>
                {unavailable
                    ? <LoadError onRetry={load}>Shop details could not be loaded.</LoadError>
                    : <EmptyState message="Shop detail not found." />}
            </div>
        );
    }

    const { shop, owner, verification, domain, billing, abuseReports, recentAuditLogs } = detail;

    return (
        <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6 lg:p-8">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                    <Link to="/super-admin/shops" className="mb-3 inline-flex items-center gap-2 text-sm font-bold text-indigo-700 hover:text-indigo-900">
                        <ArrowLeft className="h-4 w-4" />
                        Back to shops
                    </Link>
                    <h1 className="text-2xl font-black text-slate-950">{shop.shopName}</h1>
                    <p className="mt-1 text-sm text-slate-500">{shop.subdomain} · Created {new Date(shop.createdAt).toLocaleDateString()}</p>
                </div>
                {canChangeStatus && <div className="flex flex-wrap gap-2">
                    {shop.approvalStatus !== 'Approved' && <button disabled={actionLoading} onClick={() => updateStatus('Approved')} className="rounded-xl border border-emerald-200 px-4 py-2.5 text-sm font-bold text-emerald-700 hover:bg-emerald-50">Approve</button>}
                    {shop.approvalStatus !== 'Suspended' && <button disabled={actionLoading} onClick={() => updateStatus('Suspended')} className="rounded-xl border border-rose-200 px-4 py-2.5 text-sm font-bold text-rose-700 hover:bg-rose-50">Suspend</button>}
                </div>}
            </div>

            <div className="grid gap-4 md:grid-cols-4">
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-sm text-slate-500">Status</p><div className="mt-2"><StatusBadge value={shop.approvalStatus} /></div></div>
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-sm text-slate-500">Active</p><p className="mt-2 text-lg font-black">{shop.isActive ? 'Yes' : 'No'}</p></div>
                {billing && <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-sm text-slate-500">Plan</p><p className="mt-2 text-lg font-black">{billing.planDisplay || shop.plan?.name || '-'}</p></div>}
                {verification && <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-sm text-slate-500">Verification</p><div className="mt-2"><StatusBadge value={verification.status} /></div></div>}
            </div>

            {shop.suspensionReason && (
                <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
                    <strong>Suspension reason:</strong> {shop.suspensionReason}
                </div>
            )}

            <div className="grid gap-6 lg:grid-cols-2">
                <SectionCard title="Shop Overview" icon={Building2}>
                    <div className="space-y-3 p-5 text-sm">
                        {owner && <p><span className="font-bold text-slate-950">Owner:</span> {owner.fullName || '-'} / {owner.email || '-'}</p>}
                        <p><span className="font-bold text-slate-950">Subdomain:</span> {shop.subdomain}</p>
                        <p><span className="font-bold text-slate-950">Current status:</span> {shop.approvalStatus}</p>
                        {shop.suspensionReason !== undefined && <p><span className="font-bold text-slate-950">Manual suspension protected:</span> {shop.suspensionReason && !verification?.isVerificationSuspension ? 'Yes' : 'No'}</p>}
                    </div>
                </SectionCard>

                {canSeeBilling && billing && !registry && (
                    <LoadError onRetry={load}>Plan and feature settings could not be loaded.</LoadError>
                )}
                {canSeeBilling && billing && registry && <SectionCard title="Plan and Feature Flags" icon={Flag}>
                    <div className="space-y-4 p-5">
                        <label className="block">
                            <span className="text-sm font-bold text-slate-950">Plan</span>
                            <select disabled={!canChangePlan || actionLoading} value={shop.effectivePlan || ''} onChange={event => updatePlan(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm">
                                {!shop.effectivePlan && <option value="" disabled>No active plan</option>}
                                {registry.plans.map(plan => (
                                    <option key={plan.key} value={plan.key}>{plan.name}</option>
                                ))}
                            </select>
                        </label>
                        <p className="text-xs leading-5 text-slate-500">
                            Green means effectively enabled. Gray plan-excluded features cannot be enabled by shop overrides.
                        </p>
                        <div className="flex flex-wrap gap-2">
                            {registry.features
                                .filter(feature => feature.overridePolicy === 'disable_only' &&
                                    shop.featureEntitlements?.[feature.key]?.overrideKey === feature.key)
                                .map(({ key, label }) => {
                                    const entitlement = shop.featureEntitlements?.[key];
                                    const enabled = shop.effectiveFeatures?.[key] === true;
                                    const planAllowed = entitlement?.planAllowed === true;
                                    const unavailable = ['shop_unavailable', 'subscription_inactive'].includes(entitlement?.reason);
                                    return (
                                        <button
                                            key={key}
                                            type="button"
                                            onClick={() => toggleFeature(key)}
                                            disabled={!canManage || !planAllowed || actionLoading || unavailable}
                                            title={unavailable ? 'Shop or subscription is inactive' : !planAllowed
                                                ? `${label} is excluded by ${billing?.planDisplay || 'the current plan'}`
                                                : enabled ? 'Click to disable for this shop' : 'Click to enable the plan-allowed feature'}
                                            className={`rounded-full px-3 py-1.5 text-xs font-bold ${
                                                enabled
                                                    ? 'bg-emerald-50 text-emerald-700'
                                                    : planAllowed
                                                        ? 'bg-amber-50 text-amber-700'
                                                        : 'cursor-not-allowed bg-slate-100 text-slate-400'
                                            }`}
                                        >
                                            {label}
                                        </button>
                                    );
                                })}
                        </div>
                    </div>
                </SectionCard>}

                {verification && <SectionCard title="Verification Summary" icon={BadgeCheck}>
                    <div className="space-y-3 p-5 text-sm">
                        <p><span className="font-bold text-slate-950">Status:</span> {verification?.status || '-'}</p>
                        <p><span className="font-bold text-slate-950">Deadline:</span> {verification?.verificationDeadline ? new Date(verification.verificationDeadline).toLocaleString() : '-'}</p>
                        <p><span className="font-bold text-slate-950">Days left:</span> {verification?.daysLeft ?? '-'}</p>
                        <p><span className="font-bold text-slate-950">Submitted:</span> {verification?.submittedAt ? new Date(verification.submittedAt).toLocaleString() : '-'}</p>
                        <p><span className="font-bold text-slate-950">Approved:</span> {verification?.approvedAt ? new Date(verification.approvedAt).toLocaleString() : '-'}</p>
                        <p><span className="font-bold text-slate-950">Rejected:</span> {verification?.rejectedAt ? new Date(verification.rejectedAt).toLocaleString() : '-'}</p>
                        {verification?._id && <Link to="/super-admin/vendor-verifications" className="inline-flex text-sm font-bold text-indigo-700 hover:text-indigo-900">Open verification queue</Link>}
                    </div>
                </SectionCard>}

                {shop.badgeStatus !== undefined && <SectionCard title="Trusted Badge Summary" icon={ShieldCheck}>
                    <div className="space-y-3 p-5 text-sm">
                        <p><span className="font-bold text-slate-950">Badge status:</span> {shop.badgeStatus || 'none'}</p>
                        <p><span className="font-bold text-slate-950">Badge type:</span> {shop.badgeType || '-'}</p>
                        <p><span className="font-bold text-slate-950">Approved:</span> {shop.badgeApprovedAt ? new Date(shop.badgeApprovedAt).toLocaleString() : '-'}</p>
                        <p><span className="font-bold text-slate-950">Expires:</span> {shop.badgeExpiresAt ? new Date(shop.badgeExpiresAt).toLocaleString() : '-'}</p>
                        <p><span className="font-bold text-slate-950">Revoked:</span> {shop.badgeRevokedAt ? new Date(shop.badgeRevokedAt).toLocaleString() : '-'}</p>
                        {shop.badgeRevokedReason && <p><span className="font-bold text-slate-950">Revocation reason:</span> {shop.badgeRevokedReason}</p>}
                        <Link to="/super-admin/badges" className="inline-flex text-sm font-bold text-indigo-700 hover:text-indigo-900">Open badge queue</Link>
                    </div>
                </SectionCard>}

                {domain && <SectionCard title="Domain Summary" icon={Globe}>
                    <div className="space-y-3 p-5 text-sm">
                        <p><span className="font-bold text-slate-950">Domain:</span> {domain?.domain || '-'}</p>
                        <p><span className="font-bold text-slate-950">Status:</span> {domain?.status || '-'}</p>
                        <p><span className="font-bold text-slate-950">Admin note:</span> {domain?.adminNote || '-'}</p>
                        <p><span className="font-bold text-slate-950">Last checked:</span> {domain?.lastCheckedAt ? new Date(domain.lastCheckedAt).toLocaleString() : '-'}</p>
                    </div>
                </SectionCard>}
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
                {abuseReports && <SectionCard title="Abuse Summary" icon={ShieldAlert}>
                    <div className="divide-y divide-slate-100">
                        {abuseReports.length === 0 ? <EmptyState message="No abuse reports for this shop." /> : abuseReports.map(report => (
                            <div key={report._id} className="px-5 py-4 text-sm">
                                <div className="flex items-center justify-between gap-3">
                                    <p className="font-bold text-slate-950">{report.reason}</p>
                                    <StatusBadge value={report.status} />
                                </div>
                                <p className="mt-1 line-clamp-2 text-slate-500">{report.details}</p>
                            </div>
                        ))}
                    </div>
                </SectionCard>}

                {recentAuditLogs && <SectionCard title="Recent Platform Activity" icon={ClipboardList}>
                    <div className="divide-y divide-slate-100">
                        {recentAuditLogs.length === 0 ? <EmptyState message="No platform audit logs for this shop yet." /> : recentAuditLogs.map(log => (
                            <div key={log._id} className="px-5 py-4 text-sm">
                                <div className="flex items-center justify-between gap-3">
                                    <p className="font-bold text-slate-950">{log.message || log.action}</p>
                                    <StatusBadge value={log.severity} />
                                </div>
                                <p className="mt-1 text-xs text-slate-500">{log.actorEmail || log.actorRole || 'System'} · {new Date(log.createdAt).toLocaleString()}</p>
                                {log.reason && <p className="mt-1 text-xs text-slate-500">Reason: {log.reason}</p>}
                            </div>
                        ))}
                    </div>
                </SectionCard>}
            </div>

            <ReasonModal
                open={Boolean(reasonModal)}
                title={reasonModal?.title}
                warning={reasonModal?.warning}
                reason={reason}
                setReason={setReason}
                onCancel={() => setReasonModal(null)}
                onConfirm={confirmReasonAction}
                confirmLabel={reasonModal?.confirmLabel}
                loading={actionLoading}
            />
        </div>
    );
};

export default ShopDetail;
