import { useRef, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { toast } from 'react-hot-toast';
import API from '../../api/api';
import { csvToProducts, MAX_CATALOG_IMPORT_ROWS } from '../../utils/catalogCsv.js';
import { canApplyImport, csvTemplate, hasImportPreview } from '../../utils/catalogWorkspace.js';
import { ChangeReview, CostWarnings, ThresholdScope } from './CatalogReview.jsx';

const download = (blob, name) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
};

const CatalogTransfer = ({ selected, filters, resultsReady, refresh }) => {
    const [scope, setScope] = useState('all');
    const [mode, setMode] = useState('create');
    const [blankPolicy, setBlankPolicy] = useState('keep');
    const [thresholdScope, setThresholdScope] = useState('product');
    const [draft, setDraft] = useState(null);
    const [result, setResult] = useState(null);
    const [busy, setBusy] = useState(false);
    const lock = useRef(false);
    const readSequence = useRef(0);
    const update = mode === 'update';
    const ready = canApplyImport(draft, result, mode);
    const canExport = scope === 'all' || (resultsReady && (scope !== 'selected' || selected.length > 0));
    const priceRows = result?.pricePreview || [];
    const variants = new Map(priceRows.map(row => [row.row, row.variants]));

    const exportCsv = async () => {
        if (!canExport) return;
        const params = scope === 'selected' ? { ids: selected.join(',') } : scope === 'filtered' ? filters : {};
        try {
            const response = await API.get('/admin/products/export.csv', { responseType: 'blob', params });
            download(response.data, 'product-summary.csv');
        } catch { toast.error('Export failed. Please retry.'); }
    };

    const chooseFile = async event => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file || lock.current) return;
        const sequence = ++readSequence.current;
        // Invalidate the old file before any checks or asynchronous reads.
        setDraft(null);
        setResult(null);
        if (draft) setBlankPolicy('keep');
        try {
            if (file.size > 5 * 1024 * 1024) throw new Error('Choose a CSV up to 5 MB.');
            const rows = csvToProducts(await file.text());
            if (sequence !== readSequence.current) return;
            if (!rows.length || rows.length > MAX_CATALOG_IMPORT_ROWS) throw new Error(`Choose a CSV with 1–${MAX_CATALOG_IMPORT_ROWS} products.`);
            setDraft({ rows, key: crypto.randomUUID(), name: file.name });
        } catch (err) {
            if (sequence === readSequence.current) setResult({ error: `${file.name} — ${err.message || 'Cannot read CSV.'}` });
        }
    };

    const runImport = async preview => {
        if (lock.current || !draft || (!preview && !ready)) return;
        lock.current = true;
        setBusy(true);
        if (preview) setResult(null);
        try {
            const { data } = await API.post('/admin/products/bulk-import', {
                products: draft.rows, mode, dryRun: preview, operationId: draft.key,
                thresholdScope: update ? thresholdScope : 'product',
                blankPolicy: update ? blankPolicy : 'keep',
                ...(!preview && update && { expectedVersions: result.versions })
            });
            const response = { ...data, key: draft.key };
            if (data.preview && !hasImportPreview(draft, response, mode)) {
                setResult({ error: 'The preview is incomplete. Validate the file again before applying.' });
            } else if (data.preview) {
                setResult(response);
            } else if (data.success && (!preview || data.replayed)) {
                const message = `${draft.name} · ${data.count} product${data.count === 1 ? '' : 's'} ${update ? 'updated' : 'created'}.`;
                setResult({ ...response, message });
                setDraft(null);
                setBlankPolicy('keep');
                toast.success(message);
                await refresh();
            } else {
                setResult({ error: 'Could not confirm this import. Validate the file again.' });
            }
        } catch (err) {
            const data = err.response?.data;
            setResult({
                error: data?.error || 'Connection interrupted. Validate this same file again to check its status.',
                errors: Array.isArray(data?.errors) ? data.errors : []
            });
        } finally {
            lock.current = false;
            setBusy(false);
        }
    };

    return <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <section className="min-w-0 space-y-4 rounded-2xl border bg-white p-4 sm:p-6 [overflow-wrap:anywhere]">
            <h2 className="text-lg font-bold">Import products</h2>
            <p className="text-sm text-slate-600">Upload up to {MAX_CATALOG_IMPORT_ROWS} rows and 5 MB. Validate the file and review changes before applying. If a row fails, nothing is saved.</p>
            <div className="flex flex-wrap gap-2">
                {['create', 'update'].map(type => <button key={type} onClick={() => download(new Blob([csvTemplate(type)], { type: 'text/csv' }), `catalog-${type}-template.csv`)}
                    className="inline-flex min-h-10 items-center gap-2 rounded-lg border px-3 text-sm font-semibold text-indigo-700">
                    <Download size={15} />Download {type} template
                </button>)}
            </div>
            <label className="block text-sm font-bold">Import mode
                <select disabled={busy} value={mode} onChange={event => { setMode(event.target.value); setBlankPolicy('keep'); setResult(null); }}
                    className="mt-1 block w-full rounded-lg border p-2 font-normal">
                    <option value="create">Create new products</option>
                    <option value="update">Update existing products by ID</option>
                </select>
            </label>
            <p className="text-sm text-slate-600">{update
                ? 'Use the id from a summary export. Keep totalStock and URLs unchanged. Edit stock, SKU, images and descriptions in the product editor. Scheduled publication is preserved.'
                : 'Include a title for every product. Use stock for opening quantities. Products start as drafts unless you supply a status.'} Separate tags with a | character.</p>
            {update && <div className="space-y-3 rounded-xl bg-slate-50 p-3 text-sm">
                <ThresholdScope value={thresholdScope} disabled={busy} onChange={value => { setThresholdScope(value); setResult(null); }} />
                <label className="block">Blank cells
                    <select disabled={busy} value={blankPolicy} onChange={event => { setBlankPolicy(event.target.value); setResult(null); }}
                        className="mt-1 block w-full rounded-lg border bg-white p-2">
                        <option value="keep">Keep existing values</option>
                        <option value="clear">Clear optional fields</option>
                    </select>
                </label>
                <p className={blankPolicy === 'clear' ? 'font-semibold text-rose-800' : 'text-slate-600'}>
                    {blankPolicy === 'clear' ? 'Blank cells will remove category, tags, SEO title and SEO description where those columns are present.' : 'Blank cells keep existing values.'} Omitted columns always stay unchanged.
                </p>
            </div>}
            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg bg-indigo-600 px-4 text-sm font-bold text-white focus-within:ring-2 focus-within:ring-indigo-300">
                <Upload size={16} />Choose CSV
                <input aria-label="Choose catalog CSV" type="file" accept=".csv" disabled={busy} onChange={chooseFile} className="sr-only" />
            </label>
            {draft && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-3">
                <p className="min-w-0 text-sm font-semibold">{draft.name} · {draft.rows.length} row{draft.rows.length === 1 ? '' : 's'}</p>
                <button disabled={busy} onClick={() => runImport(true)} className="rounded-lg border bg-white px-4 py-2 text-sm font-bold disabled:opacity-60">{busy ? 'Processing…' : 'Validate rows'}</button>
            </div>}
            {result?.preview && <div className="space-y-3">
                <p role="status" className="text-sm font-semibold">
                    {result.count} to {update ? 'update' : 'create'} · {result.unchangedCount} unchanged · {result.warningCount} warning{result.warningCount === 1 ? '' : 's'}
                </p>
                {!update && <p className="text-sm">{result.remaining == null ? 'Your plan has unlimited product slots.' : `${result.remaining} product slots available before this import.`}</p>}
                <div className="max-h-[55vh] space-y-2 overflow-auto">
                    {result.previewRows.map(row => <ChangeReview key={row.row} row={row} variants={variants.get(row.row)} creating={!update} />)}
                </div>
                <CostWarnings rows={priceRows} />
                {ready && <button disabled={busy} onClick={() => runImport(false)} className="w-full rounded-lg bg-indigo-600 px-4 py-3 font-bold text-white disabled:opacity-50">
                    Apply {result.count} {update ? 'update' : 'new product'}{result.count === 1 ? '' : 's'} from {draft.name}
                </button>}
            </div>}
            {result && !result.preview && <div role={result.success ? 'status' : 'alert'} className={`rounded-xl p-4 text-sm ${result.success ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-800'}`}>
                <p>{result.error || result.message}</p>
                {result.errors?.map(item => <p key={item.row}>Row {item.row}: {item.error}</p>)}
                {result.errors?.length > 0 && <button onClick={() => download(new Blob([JSON.stringify(result.errors, null, 2)], { type: 'application/json' }), 'catalog-import-errors.json')} className="mt-2 font-bold underline">Download row errors</button>}
            </div>}
        </section>
        <section className="min-w-0 space-y-3 rounded-2xl border bg-white p-4">
            <h2 className="font-bold">Export product summary</h2>
            <p className="text-sm text-slate-600">Includes product IDs for updates. Images, descriptions and individual variants are excluded.</p>
            <label className="block text-sm">Export scope
                <select aria-label="Export scope" value={scope} onChange={e => setScope(e.target.value)} className="mt-1 block w-full rounded-lg border p-2">
                    <option value="all">All products</option>
                    <option value="filtered">Current filters</option>
                    <option value="selected">Selected products ({selected.length})</option>
                </select>
            </label>
            {!canExport && <p className="text-sm text-amber-800">{!resultsReady ? 'Wait for current product results or retry.' : 'Select products in Products & bulk edit first.'}</p>}
            <button disabled={!canExport} onClick={exportCsv} className="rounded-lg border bg-white px-4 py-2 text-sm font-bold disabled:opacity-50">Download summary CSV</button>
        </section>
    </div>;
};

export default CatalogTransfer;
