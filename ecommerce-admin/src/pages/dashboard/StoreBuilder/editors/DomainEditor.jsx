import { Copy, Globe, RefreshCw } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { BuilderButton, BuilderCard, BuilderInput } from '../builderUi.jsx';

// Use full names. The DNS provider's zone may be a delegated subdomain or span several labels.
const getDomainRecordHint = (domain, target) => {
    if (!domain || !target) return null;
    const ipv4 = /^\d{1,3}(?:\.\d{1,3}){3}$/.test(target);
    const subdomain = domain.split('.').length > 2;
    if (ipv4 && subdomain) return null;
    const type = ipv4 ? 'A' : subdomain ? 'CNAME' : 'ALIAS / ANAME';
    return { type, host: domain };
};

const getDomainConnectionLabels = (customDomain = {}, dnsTarget = '') => {
    const ownershipVerified = customDomain?.ownershipVerified === true;
    const routingConnected = customDomain?.routingVerified === true || customDomain?.manuallyVerifiedRouting === true;
    const rawStatus = customDomain?.status || 'NotConfigured';
    return {
        displayStatus: rawStatus === 'Verified' && !routingConnected
            ? (ownershipVerified || customDomain?.lastDnsCheckStatus === 'verified' ? 'RoutingPending' : 'PendingVerification')
            : rawStatus,
        ownershipLabel: ownershipVerified ? 'Verified' : 'Not verified',
        routingLabel: routingConnected
            ? (customDomain?.manuallyVerifiedRouting ? 'Manually approved' : 'Connected')
            : (dnsTarget ? 'Not connected' : 'Not configured'),
        complete: rawStatus === 'Verified' && ownershipVerified && routingConnected && !customDomain.planInactive
    };
};

const copyDomainValue = async (value, label = 'Value') => {
    if (!value) return;
    try {
        await navigator.clipboard.writeText(value);
        toast.success(`${label} copied`);
    } catch {
        toast.error('Could not copy value');
    }
};

export const DomainEditor = ({
    customDomain,
    setCustomDomain,
    hasUnsavedChanges,
    checkingDomain,
    busy,
    onCheckDomain
}) => (
    <BuilderCard title="Domain" description="Save the hostname before adding DNS records." icon={Globe}>
        <BuilderInput
            label="Custom domain"
            value={customDomain.domain || ''}
            onChange={event => setCustomDomain(previous => ({ ...previous, domain: event.target.value }))}
            disabled={busy}
            placeholder="www.example.com"
            help="Enter the exact hostname customers will use, without a protocol or path."
            data-field-path="customDomain.domain"
        />
        {hasUnsavedChanges ? (
            <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                {customDomain.domain?.trim()
                    ? 'Save the domain to get its DNS instructions. Changing the hostname disconnects the previous domain.'
                    : 'Saving an empty hostname disconnects the current domain.'}
            </p>
        ) : (
            <SavedDomainStatus customDomain={customDomain} checkingDomain={checkingDomain} busy={busy} onCheckDomain={onCheckDomain} />
        )}
    </BuilderCard>
);

const SavedDomainStatus = ({ customDomain, checkingDomain, busy, onCheckDomain }) => {
    const txtHost = `_scaleup.${customDomain.domain}`;
    const expectedTxtValue = customDomain.expectedTxtValue
        || (customDomain.verificationToken ? `scaleup-verification=${customDomain.verificationToken}` : '');
    const dnsTarget = customDomain.dnsTarget || '';
    const domainRecord = getDomainRecordHint(customDomain.domain, dnsTarget);
    const connectionLabels = getDomainConnectionLabels(customDomain, dnsTarget);
    return (
        <>
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-600">
                <div className="flex items-center justify-between gap-3">
                    <span>Status</span>
                    <span className="rounded-full bg-white px-2.5 py-1 text-xs font-bold text-slate-900 ring-1 ring-slate-200">{connectionLabels.displayStatus}</span>
                </div>
                <div className="mt-2 grid gap-1 text-xs text-slate-500">
                    <span>Ownership: {connectionLabels.ownershipLabel}</span>
                    <span>Routing: {connectionLabels.routingLabel}</span>
                    <span>DNS verification: {connectionLabels.complete ? 'Complete' : 'Pending'}</span>
                    {connectionLabels.complete && <span>Confirm HTTPS and the correct storefront in a browser before sharing this address.</span>}
                    <span>Last checked: {customDomain.lastCheckedAt ? new Date(customDomain.lastCheckedAt).toLocaleString() : 'Not checked yet'}</span>
                    <span>DNS result: {customDomain.lastDnsCheckStatus || 'Not checked'}</span>
                </div>
                {customDomain.lastDnsCheckError && (
                    <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-800 ring-1 ring-amber-100">{customDomain.lastDnsCheckError}</p>
                )}
                {customDomain.adminNote && (
                    <p className="mt-2 rounded-lg bg-white px-3 py-2 text-xs leading-5 text-slate-600 ring-1 ring-slate-200">Admin note: {customDomain.adminNote}</p>
                )}
            </div>
            <div className="rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-600">
                <div className="font-bold text-slate-950">DNS instructions</div>
                {customDomain.domain && expectedTxtValue ? (
                    <div className="mt-3 space-y-2">
                        <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs">
                            <div className="mb-2 font-bold text-slate-800">Step 1: Add TXT record to prove ownership</div>
                            <div className="grid gap-2 sm:grid-cols-3">
                                <span><strong>Type</strong><br />TXT</span>
                                <span className="min-w-0 break-all"><strong>Full name</strong><br />{txtHost}</span>
                                <span className="min-w-0"><strong>Value</strong><br /><span className="break-all">{expectedTxtValue}</span></span>
                            </div>
                            <p className="mt-2 text-slate-500">Keep this record for future checks. If your provider appends the zone automatically, omit that suffix from each full name. For www.example.com in the example.com zone, enter _scaleup.www for TXT and www for routing.</p>
                            <div className="mt-2 flex flex-wrap gap-2">
                                <BuilderButton variant="secondary" className="px-2 py-1 text-xs" onClick={() => copyDomainValue(txtHost, 'TXT host')}><Copy size={13} /> Copy host</BuilderButton>
                                <BuilderButton variant="secondary" className="px-2 py-1 text-xs" onClick={() => copyDomainValue(expectedTxtValue, 'TXT value')}><Copy size={13} /> Copy value</BuilderButton>
                            </div>
                        </div>
                        {dnsTarget && domainRecord ? (
                            <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs">
                                <div className="mb-2 font-bold text-slate-800">Step 2: Point your domain to Scaleup</div>
                                <div className="grid gap-2 sm:grid-cols-3">
                                    <span><strong>Type</strong><br />{domainRecord.type}</span>
                                    <span className="min-w-0 break-all"><strong>Full name</strong><br />{domainRecord.host}</span>
                                    <span className="min-w-0"><strong>Target</strong><br /><span className="break-all">{dnsTarget}</span></span>
                                </div>
                                <p className="mt-2 text-slate-500">This routing record is required before customers can open your storefront on this domain.</p>
                                <p className="mt-2 rounded-md bg-white px-2 py-1 text-slate-600 ring-1 ring-slate-200">If this hostname is your zone root, confirm the routing method with support before making changes. A flattened record may need manual review.</p>
                                <div className="mt-2 flex flex-wrap gap-2">
                                    <BuilderButton variant="secondary" className="px-2 py-1 text-xs" onClick={() => copyDomainValue(domainRecord.host, 'DNS host')}><Copy size={13} /> Copy host</BuilderButton>
                                    <BuilderButton variant="secondary" className="px-2 py-1 text-xs" onClick={() => copyDomainValue(dnsTarget, 'DNS target')}><Copy size={13} /> Copy target</BuilderButton>
                                </div>
                            </div>
                        ) : (
                            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-800 ring-1 ring-amber-100">Ask support to confirm the routing target for this hostname before making changes.</p>
                        )}
                        <p className="text-xs leading-5 text-slate-500">Check after the records have propagated. A failed recheck can disconnect the domain. Wait at least 30 seconds between checks.</p>
                        <BuilderButton onClick={onCheckDomain} disabled={busy} className="w-full">
                            <RefreshCw size={15} className={checkingDomain ? 'animate-spin' : ''} />
                            {checkingDomain ? 'Checking DNS...' : 'Check verification'}
                        </BuilderButton>
                    </div>
                ) : (
                    <p className="mt-2 text-xs leading-5 text-slate-500">Save the domain to get its ownership verification value.</p>
                )}
            </div>
        </>
    );
};

export default DomainEditor;
