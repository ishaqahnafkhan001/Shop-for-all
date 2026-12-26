import { useEffect, useRef, useState } from 'react';
import { ReceiptText, ShieldCheck } from 'lucide-react';
import API from '../../api/api';
import { formatFinanceAmount, parseFinanceAmount } from '../../utils/financeAmount';
import { SectionCard } from './SuperAdminComponents';

const labels = {
    collection: 'Customer collection',
    remittance: 'Merchant payout',
    refund: 'Completed refund',
    reversal: 'Reversal',
    correction: 'Correct a delivery or refund fact'
};
const input = 'mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base font-normal text-slate-950';
const button = 'min-h-11 rounded-lg bg-indigo-700 px-4 text-sm font-bold text-white hover:bg-indigo-800 disabled:opacity-50';
const resource = id => '/super-admin/finance/orders/' + encodeURIComponent(id);
const failureMessage = error => {
    switch (error.response?.data?.code) {
        case 'RECENT_AUTH_REQUIRED': return 'Confirm your password and look up the order again.';
        case 'FINANCE_INVALID': return 'Review the record type, IDs and input format before trying again.';
        case 'FINANCE_ORDER_MISSING': return 'This order was not found.';
        case 'FINANCE_FORBIDDEN': return 'Finance access denied. Approval requires a different authorized reviewer.';
        case 'FINANCE_REVIEW_REQUIRED': return 'On hold for review. Do not resubmit the evidence.';
        case 'FINANCE_UNAVAILABLE': return 'Finance verification is unavailable. Keep the transaction on hold. Check the latest records before any retry.';
        case 'FINANCE_CONFLICT': return 'The order changed or the reference was already used. Check the latest record.';
        default: return 'Could not confirm the result. Look up the order and check its records before trying again.';
    }
};

function Records({ entries }) {
    return (
        <ul className="divide-y divide-slate-100">
            {entries.map(entry => (
                <li key={entry.operationId} className="flex flex-wrap justify-between gap-2 px-5 py-3 text-sm">
                    <div className="min-w-0">
                        <strong>{labels[entry.kind]}</strong>
                        <p className="break-all font-mono text-xs text-slate-600">{entry.operationId}</p>
                        {entry.returnId && (
                            <p className="mt-1 break-all text-xs text-slate-700">
                                Return {entry.returnId} · Delivery {formatFinanceAmount(entry.shippingPaisa)} · Tax {formatFinanceAmount(entry.taxPaisa)}
                            </p>
                        )}
                        {entry.reverses && <p className="mt-1 break-all text-xs">Reverses {entry.reverses}</p>}
                    </div>
                    <span className="font-bold tabular-nums">{formatFinanceAmount(entry.amountPaisa)}</span>
                </li>
            ))}
        </ul>
    );
}

function EvidenceForm({ proposal, onRecord }) {
    const [kind, setKind] = useState('collection');
    const [invalid, setInvalid] = useState('');
    const form = useRef(null);

    // Keep evidence out of React state, history, persisted drafts and the page cache.
    useEffect(() => {
        const clear = () => form.current?.reset();
        window.addEventListener('pagehide', clear);
        return () => window.removeEventListener('pagehide', clear);
    }, []);

    const submit = event => {
        event.preventDefault();
        const fields = Object.fromEntries(new FormData(event.currentTarget));
        if (fields.reason.trim().length < 10 || fields.evidence.trim().length < 24 ||
            /https?:|www\.|data:/i.test(fields.reason + ' ' + fields.evidence)) {
            setInvalid('Enter a reason of at least 10 characters and private evidence of at least 24 characters. Omit links.');
            return;
        }
        const payload = { reason: fields.reason.trim(), evidence: fields.evidence.trim() };
        if (!proposal) {
            const amountPaisa = kind === 'correction' && /^0(?:\.0{1,2})?$/.test(fields.amount) ? 0 : parseFinanceAmount(fields.amount);
            if (amountPaisa === null) {
                setInvalid('Enter a positive BDT amount with up to two decimal places.');
                return;
            }
            if (kind === 'refund') {
                for (const name of ['shippingPaisa', 'taxPaisa']) {
                    const value = fields[name];
                    payload[name] = /^0(?:\.0{1,2})?$/.test(value) ? 0 : parseFinanceAmount(value);
                    if (payload[name] === null) {
                        setInvalid('Enter a valid delivery and tax amount with up to two decimal places.');
                        return;
                    }
                }
            }
            Object.assign(payload, { kind, amountPaisa, currency: 'BDT', operationId: crypto.randomUUID(),
                externalReference: fields.reference, ...(fields.returnId && { returnId: fields.returnId.toLowerCase() }),
                ...(fields.reverses && { reverses: fields.reverses }) });
        }
        event.currentTarget.reset();
        onRecord(payload, proposal);
    };

    return (
        <form ref={form} onSubmit={submit} method="post" autoComplete="off" className="space-y-4 p-5 text-sm font-semibold text-slate-800">
            {proposal ? (
                <p className="text-sm font-normal">
                    Independently verify the amount and order. Re-enter the same evidence from the private source.
                    The person who proposed this entry cannot approve it.
                </p>
            ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                    <label>Record type
                        <select className={input} value={kind} onChange={event => setKind(event.target.value)}>
                            {Object.entries(labels).map(([key, text]) => <option value={key} key={key}>{text}</option>)}
                        </select>
                    </label>
                    <label>Amount on evidence (BDT)
                        <input className={input} name="amount" maxLength={17} required inputMode="decimal" placeholder="0.00" />
                    </label>
                    <label>External reference
                        <input className={input} name="reference" required minLength={6} maxLength={100}
                            pattern={'[A-Za-z0-9_.:\\-]+'} autoCapitalize="off" spellCheck={false} />
                    </label>
                    {kind === 'refund' && (
                        <>
                            <label>Return ID
                                <input className={input} name="returnId" required pattern="[0-9a-fA-F]{24}" />
                            </label>
                            <label>Delivery included in refund (BDT)
                                <input className={input} name="shippingPaisa" defaultValue="0" required inputMode="decimal" maxLength={17} />
                            </label>
                            <label>Tax included in refund (BDT)
                                <input className={input} name="taxPaisa" defaultValue="0" required inputMode="decimal" maxLength={17} />
                            </label>
                        </>
                    )}
                    {kind === 'correction' && <label>Original fact ID
                        <input className={input} name="reverses" required pattern="[0-9a-f]{24}" />
                        <span className="text-xs">Full value only. Approval puts the order on hold for review. No inventory or money moves.</span>
                    </label>}
                    {kind === 'reversal' && (
                        <label>Original operation ID
                            <input className={input} name="reverses" required minLength={36} maxLength={36} />
                        </label>
                    )}
                </div>
            )}
            <label className="block">Reason for {proposal ? 'approval' : 'proposal'}
                <input className={input} name="reason" required minLength={10} maxLength={320} spellCheck={false} />
            </label>
            <label className="block">Private evidence
                <textarea name="evidence" className={input} required minLength={24} maxLength={4096} rows={3}
                    spellCheck={false} autoComplete="off" autoCapitalize="off" autoCorrect="off" aria-describedby="evidence-note" />
            </label>
            <p id="evidence-note" className="text-xs font-normal text-slate-600">
                Use the private receipt text. Omit links, credentials and unrelated personal details.
                Evidence is cleared on submission.
            </p>
            {invalid && <p role="alert" className="text-rose-800">{invalid}</p>}
            <button className={button} type="submit">{proposal ? 'Approve record' : 'Submit for approval'}</button>
        </form>
    );
}

export default function CodReconciliation() {
    const [record, setRecord] = useState(null);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');
    const [error, setError] = useState('');
    const inFlight = useRef(false);

    const refresh = async (id, payload, proposal) => {
        if (inFlight.current) return;
        inFlight.current = true;
        setBusy(true);
        setError('');
        setMessage('');
        setRecord(null);
        try {
            if (payload) {
                const path = proposal
                    ? '/super-admin/finance/proposals/' + encodeURIComponent(proposal.operationId) + '/approve'
                    : resource(id) + '/proposals';
                await API.post(path, { ...payload, version: record.version });
                setMessage(proposal ? 'Approval recorded.' : 'Submitted for independent approval.');
            }
            const { data } = await API.get(resource(id));
            if (data.data?.orderId !== id || !Number.isSafeInteger(data.data.version)) throw new Error('Invalid summary');
            setRecord(data.data);
        } catch (err) {
            setError(failureMessage(err));
        } finally {
            inFlight.current = false;
            setBusy(false);
        }
    };
    const pending = record?.pending ?? [];
    return (
        <main className="mx-auto max-w-4xl space-y-5 p-4 sm:p-6 lg:p-8">
            <header>
                <h1 className="text-2xl font-black text-slate-950">COD reconciliation</h1>
                <p className="mt-1 text-sm text-slate-600">
                    Records require two authorized reviewers and independent evidence verification.
                    Keep entries pending when verification is unavailable. No money moves here.
                </p>
            </header>
            <form className="flex flex-wrap items-end gap-3" onSubmit={event => {
                event.preventDefault();
                refresh(event.currentTarget.elements.lookup.value.toLowerCase());
            }}>
                <label className="min-w-0 flex-1 basis-56 text-sm font-semibold">Order ID
                    <input className={input} name="lookup" required pattern="[a-fA-F0-9]{24}" autoComplete="off"
                        onChange={() => { setRecord(null); setError(''); setMessage(''); }}
                        disabled={busy} spellCheck={false} />
                </label>
                <button type="submit" disabled={busy} className={button}>{busy ? 'Checking…' : 'Look up order'}</button>
            </form>
            {message && <p role="status" className="font-bold text-emerald-800">{message}</p>}
            {error && <p role="alert" className="font-bold text-rose-800">{error}</p>}
            {record && <>
                <SectionCard title="Order balances" icon={ReceiptText}>
                    <dl className="grid gap-4 p-5 sm:grid-cols-2">
                        {[
                            ['Order value', record.totalPaisa], ['Verified collection', record.collectedPaisa],
                            ['Verified payout', record.remittedPaisa], ['Outstanding remittance', record.outstandingRemittancePaisa],
                            ['Completed refunds', record.refundedPaisa]
                        ].map(([title, value]) => (
                            <div key={title}>
                                <dt className="text-sm font-semibold text-slate-500">{title}</dt>
                                <dd className="break-words text-lg font-black tabular-nums">{formatFinanceAmount(value)}</dd>
                            </div>
                        ))}
                    </dl>
                </SectionCard>
                {record.recordedFacts?.length > 0 && <SectionCard title="Recorded facts">
                    <ul className="space-y-2 p-4 text-sm">{record.recordedFacts.map(fact =>
                        <li key={fact._id}>{fact.kind} <code className="break-all">{fact._id}</code></li>)}</ul>
                </SectionCard>}
                {record.approved?.length > 0 && (
                    <SectionCard title="Approved records"><Records entries={record.approved} /></SectionCard>
                )}
                {record.held ? (
                    <p role="alert" className="rounded-lg bg-amber-50 p-4 font-bold text-amber-900">
                        On hold for review. No further records can be submitted.
                    </p>
                ) : (
                    <SectionCard title={pending.length ? 'Awaiting independent approval' : 'Propose a record'} icon={ShieldCheck}>
                        {pending.length > 0 && <Records entries={pending} />}
                        {pending.length < 2 && (
                            <EvidenceForm key={record.version} proposal={pending[0]}
                                onRecord={(payload, proposal) => refresh(record.orderId, payload, proposal)} />
                        )}
                    </SectionCard>
                )}
            </>}
        </main>
    );
}
