import { Link } from 'react-router-dom';
import { LockKeyhole } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { FEATURE_LABELS, FEATURE_MESSAGES, hasFeature } from '../utils/featureAccess';

const LockedFeature = ({ feature }) => {
    const label = FEATURE_LABELS[feature] || 'This feature';
    const message = FEATURE_MESSAGES[feature] || 'This feature is not enabled for your store.';

    return (
        <div className="mx-auto flex max-w-3xl flex-col items-center justify-center p-6 text-center sm:p-10">
            <div className="rounded-2xl bg-slate-100 p-4 text-slate-500">
                <LockKeyhole className="h-8 w-8" />
            </div>
            <h1 className="mt-5 text-2xl font-black text-slate-950">{label} is not available</h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-slate-500">
                {message} Contact support or upgrade your plan to use it.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
                <Link
                    to="/dashboard/settings"
                    className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50"
                >
                    View settings
                </Link>
                <a
                    href="mailto:support@scaleup.codes"
                    className="rounded-xl bg-slate-950 px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-800"
                >
                    Contact support
                </a>
            </div>
        </div>
    );
};

const DomainAccessNotice = ({ user, status }) => {
    const owner = user?.role === 'VendorAdmin';
    const plans = status?.reason === 'plan_disabled';
    const provisioning = status?.reason === 'shop_override_disabled' && status.planAllowed;
    const billing = status?.reason === 'subscription_inactive';
    const showBilling = owner && (plans || billing);
    let explanation = 'We could not confirm access to custom domains for this store. Review your store status before changing DNS.';
    if (provisioning) {
        explanation = 'Custom domains are included in your plan. Setup is disabled for this store. Ask Help & Support to review domain access before you change any DNS records.';
    } else if (plans) {
        explanation = 'Custom domains are available on Growth and Pro. Your current plan does not include domain setup.';
    } else if (billing) {
        explanation = 'Your subscription is inactive. Review the subscription before setting up a custom domain.';
    }

    return (
        <div className="mx-auto max-w-xl rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
            <LockKeyhole className="h-6 w-6 text-slate-500" aria-hidden="true" />
            <h1 className="mt-4 text-2xl font-black text-slate-950">Custom domain access</h1>
            <p className="mt-3 text-sm leading-6 text-slate-700">{explanation}</p>
            {!owner && <p className="mt-2 text-sm text-slate-600">Ask the store owner to review access.</p>}
            <Link
                to={showBilling ? '/dashboard/billing' : '/dashboard/support'}
                className="mt-5 inline-flex rounded-xl bg-slate-950 px-4 py-3 text-sm font-bold text-white"
            >
                {showBilling ? (plans ? 'Compare plans' : 'Review billing') : 'Open Help & Support'}
            </Link>
        </div>
    );
};

const RequireFeature = ({ feature, children }) => {
    const { user } = useAuth();

    if (feature === 'customDomain') {
        const statuses = user?.planAccess?.featureStatuses;
        if (statuses?.customDomain?.enabled !== true || statuses?.storeBuilder?.enabled !== true) {
            return <DomainAccessNotice user={user} status={statuses?.customDomain} />;
        }
    }

    if (!hasFeature(user, feature)) {
        return <LockedFeature feature={feature} />;
    }

    return children;
};

export default RequireFeature;
