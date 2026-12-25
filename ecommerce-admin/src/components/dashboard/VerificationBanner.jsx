import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, BadgeCheck, Clock, ShieldCheck } from 'lucide-react';
import { toast } from 'react-hot-toast';
import API from '../../api/api';
import { useAuth } from '../../context/AuthContext';
import { verificationReminder, VERIFICATION_CHANGED } from '../../utils/verificationReminder';

const statusCopy = {
    approved: {
        tone: 'border-emerald-200 bg-emerald-50 text-emerald-900',
        icon: BadgeCheck,
        title: 'NID approved',
        body: 'Verify the owner phone number to complete vendor verification.'
    },
    verified: {
        tone: 'border-emerald-200 bg-emerald-50 text-emerald-900',
        icon: BadgeCheck,
        title: 'Vendor verified',
        body: 'Your NID and owner phone verification are complete.'
    },
    pending: {
        tone: 'border-amber-200 bg-amber-50 text-amber-950',
        icon: Clock,
        title: 'Verification under review',
        body: 'Your NID documents are waiting for Super Admin review.'
    },
    rejected: {
        tone: 'border-rose-200 bg-rose-50 text-rose-950',
        icon: AlertTriangle,
        title: 'Verification needs changes',
        body: 'Review the rejection reason and submit corrected NID documents.'
    },
    suspended: {
        tone: 'border-rose-200 bg-rose-50 text-rose-950',
        icon: AlertTriangle,
        title: 'Store suspended until verification',
        body: 'Submit NID verification and wait for approval to reopen the storefront.'
    },
    default: {
        tone: 'border-indigo-200 bg-indigo-50 text-indigo-950',
        icon: ShieldCheck,
        title: 'Vendor verification required',
        body: 'Submit your NID and verify owner phone within the deadline to keep the store active.'
    }
};

statusCopy.nidOnly = { ...statusCopy.default, body: 'Owner phone verified. Submit your NID before the deadline to keep the store active.' };
statusCopy.approvedPhoneVerified = { ...statusCopy.approved, body: 'Your NID is approved and your owner phone is verified. Check the latest verification status.' };

const VerificationBanner = ({ compact = false }) => {
    const { user } = useAuth();
    const [status, setStatus] = useState(null);
    const verifiedToastShownRef = useRef(false);
    const requestId = useRef(null);

    const loadStatus = useCallback(async () => {
        if (!['VendorAdmin', 'VendorStaff'].includes(user?.role)) return;
        const id = Symbol();
        requestId.current = id;
        try {
            const { data } = await API.get('/admin/vendor-verification/status');
            if (requestId.current === id) setStatus(data.data || null);
        } catch {
            if (requestId.current === id) setStatus(null);
        }
    }, [user?.role]);

    useEffect(() => {
        const timer = window.setTimeout(loadStatus, 0);
        window.addEventListener(VERIFICATION_CHANGED, loadStatus);
        return () => {
            requestId.current = null;
            window.clearTimeout(timer);
            window.removeEventListener(VERIFICATION_CHANGED, loadStatus);
        };
    }, [loadStatus]);

    useEffect(() => {
        if (!status?.isVendorVerified || verifiedToastShownRef.current) return;
        const toastKey = `vendor-verification-complete:${user?._id || user?.id || 'vendor'}`;
        verifiedToastShownRef.current = true;
        if (window.sessionStorage.getItem(toastKey) === 'shown') {
            return;
        }
        window.sessionStorage.setItem(toastKey, 'shown');
        toast.success('Vendor verification is complete.');
    }, [status?.isVendorVerified, user?._id, user?.id]);

    if (!status || !['VendorAdmin', 'VendorStaff'].includes(user?.role)) return null;

    if (status.isVendorVerified) {
        return null;
    }

    const config = statusCopy[verificationReminder(status)];
    const Icon = config.icon;
    const deadline = status.deadline ? new Date(status.deadline).toLocaleDateString() : 'not set';

    const compactLabel = <>
        <Icon size={15} className="shrink-0" />
        <span>{config === statusCopy.approved ? 'Verify phone' : config.title} · {status.daysLeft > 0 ? status.daysLeft + ' days left' : deadline}</span>
    </>;
    const compactClass = `my-1 inline-flex min-h-11 min-w-0 items-center gap-1 rounded-lg border px-2 text-xs font-semibold xl:hidden ${config.tone}`;
    return <>
        {compact && (user.role === 'VendorAdmin'
            ? <Link to="/dashboard/verification" aria-label={`Open verification · ${config.title} · ${deadline}`} className={compactClass}>{compactLabel}</Link>
            : <span className={compactClass}>{compactLabel}</span>)}
        <div className={`${compact ? 'hidden xl:flex' : 'flex'} mt-3 flex-col gap-3 rounded-xl border px-4 py-3 text-sm shadow-sm sm:flex-row sm:items-center sm:justify-between ${config.tone}`}>
            <div className="flex gap-3">
                <Icon className="mt-0.5 h-5 w-5 shrink-0" />
                <div>
                    <p className="font-bold">{config.title}</p>
                    <p className="mt-0.5 leading-5">
                        {user.role === 'VendorAdmin' ? config.body : 'Ask the store owner to review the verification status.'}
                        {!status.isVendorVerified && (
                            <span className="ml-1 font-semibold">
                                {status.daysLeft > 0 ? `${status.daysLeft} days left.` : `Deadline: ${deadline}.`}
                            </span>
                        )}
                    </p>
                </div>
            </div>
            {user.role === 'VendorAdmin' && <Link
                to="/dashboard/verification"
                className="inline-flex shrink-0 items-center justify-center rounded-lg bg-white px-3 py-2 text-sm font-bold text-slate-900 shadow-sm ring-1 ring-black/5 transition hover:bg-slate-50"
            >
                Open verification
            </Link>}
        </div>
    </>;
};

export default VerificationBanner;
