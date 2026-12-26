export default function ProductQuotaNotice({ state, onRefresh, checking = false }) {
    const message = {
        pending: 'Product limits are updating. You can prepare a draft now and add the listing when the update finishes.',
        failed: 'Product limits could not be updated. Keep your draft and check again. Contact support if the problem continues.',
        review: 'Check the latest product limits before retrying your saved form.'
    }[state];
    if (!message) return null;
    return (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
            <p role="status">{message}</p>
            <button type="button" disabled={checking} onClick={onRefresh}
                className="min-h-10 text-sm font-semibold underline disabled:opacity-60">
                {checking ? 'Checking…' : 'Check product limits'}
            </button>
        </div>
    );
}
