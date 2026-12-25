import { useEffect, useState } from 'react';
import { BarChart3, RefreshCw } from 'lucide-react';
import API from '../../../../api/api';
import { BuilderDrawer } from '../shell/BuilderDrawer.jsx';

const labels = { views: 'Views', clicks: 'Clicks', rate: 'Click rate', orders: 'Orders placed' };
const ratio = row => row.views ? row.clicks / row.views : 0;
const amount = (row, metric) => metric === 'rate' ? ratio(row) : row[metric];
const formatted = (row, metric) => metric === 'rate'
    ? (row.views ? (100 * ratio(row)).toFixed(1).replace(/\.0$/, '') + '%' : '—')
    : row[metric].toLocaleString();
const selectStyle = 'mt-1 block min-h-10 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-900';

function SectionRows({ report }) {
    const [page, setPage] = useState('');
    const [sort, setSort] = useState('views');
    const pages = new Map(report.rows.map(row => [row.page, row.pageTitle]));
    const rows = report.rows.filter(row => !page || row.page === page)
        .sort((a, b) => amount(b, sort) - amount(a, sort));
    const totals = rows.reduce((sum, row) => ({
        views: sum.views + row.views, clicks: sum.clicks + row.clicks, orders: sum.orders + row.orders
    }), { views: 0, clicks: 0, orders: 0 });

    if (!rows.length) return <div className="rounded-xl border border-dashed border-slate-300 px-5 py-9 text-center">
        <BarChart3 className="mx-auto mb-3 text-emerald-700" aria-hidden />
        <p className="font-bold">No activity recorded yet</p>
        <p className="mt-1 text-sm text-slate-600">Activity appears when shoppers allow analytics and browse published sections. Builder previews stay private.</p>
    </div>;
    return <>
        <div className="grid grid-cols-2 gap-3 text-xs font-semibold text-slate-600">
            <label>Store page<select className={selectStyle} value={page} onChange={e => setPage(e.target.value)}>
                <option value="">All pages</option>
                {[...pages].map(([key, title]) => <option key={key} value={key}>{title}</option>)}
            </select></label>
            <label>Rank by<select className={selectStyle} value={sort} onChange={e => setSort(e.target.value)}>
                {Object.entries(labels).map(([key, title]) => <option key={key} value={key}>{title}</option>)}
            </select></label>
        </div>
        <dl className="grid grid-cols-2 gap-3 rounded-xl bg-emerald-950 p-4 tabular-nums text-white">
            {Object.entries(labels).map(([key, label]) => <div key={key}>
                <dt className="text-xs text-emerald-100">{label}</dt>
                <dd className="break-words text-2xl font-bold">{formatted(totals, key)}</dd>
            </div>)}
        </dl>
        {report.limited && <p className="text-sm text-amber-800">Showing totals for the 500 most viewed sections only.</p>}
        <ol aria-label="Sections by performance" className="space-y-3">
            {rows.map(row => <li key={row.page + '/' + row.key} className="space-y-2 rounded-xl border border-slate-200 p-3">
                <div className="flex items-end justify-between gap-3 tabular-nums">
                    <div className="min-w-0 break-words">
                        <span className="text-xs text-slate-500">{row.pageTitle}</span>
                        <h3 className="text-sm font-bold">{row.title}</h3>
                    </div>
                    <strong className="text-base text-emerald-800">{formatted(row, sort)}</strong>
                </div>
                <div className="h-1.5 overflow-hidden rounded bg-slate-100" aria-hidden="true">
                    <div className="h-full rounded bg-emerald-600" style={{ width: (amount(row, sort) / (amount(rows[0], sort) || 1)) * 100 + '%' }} />
                </div>
                <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums text-slate-600">
                    {Object.entries(labels).map(([key, label]) => <div key={key}>
                        <dt>{label}</dt><dd className="font-bold text-slate-900">{formatted(row, key)}</dd>
                    </div>)}
                </dl>
            </li>)}
        </ol>
    </>;
}

function Report({ range }) {
    const [result, setResult] = useState(null);
    useEffect(() => {
        const controller = new AbortController();
        API.get('/admin/analytics/sections', { params: { range }, signal: controller.signal, timeout: 12000 })
            .then(response => { if (!controller.signal.aborted) setResult({ data: response.data.data }); })
            .catch(error => {
                if (!controller.signal.aborted) setResult({ error: error.response?.status === 403
                    ? 'This report requires Store Builder and Analytics access. Check your plan and staff permissions.'
                    : 'The report could not be loaded. Use Refresh to try again.' });
            });
        return () => controller.abort();
    }, [range]);
    if (!result) return <p role="status" className="text-sm">Loading section activity…</p>;
    if (result.error) return <p role="alert" className="text-sm text-amber-900">{result.error}</p>;
    return <SectionRows report={result.data} />;
}

export default function SectionAnalytics({ shopName, shopKey, planAccess, onClose }) {
    const [range, setRange] = useState('30');
    const [refresh, setRefresh] = useState(0);
    return <BuilderDrawer open title="Section analytics" description={(shopName || 'Store') + ' · Published store · Dhaka time'} onClose={onClose}>
        {planAccess?.features?.analytics === false ? <p role="status" className="text-sm text-slate-700">Your current plan does not include Analytics.</p>
            : <div className="space-y-4 text-slate-900">
                <div className="flex items-center gap-3">
                    <select aria-label="Report period" className={selectStyle} value={range} onChange={e => setRange(e.target.value)}>
                        {['7', '30', '90'].map(days => <option key={days} value={days}>Last {days} days</option>)}
                    </select>
                    <button type="button" className="inline-flex min-h-11 items-center gap-2 px-2 text-sm font-semibold text-emerald-800" onClick={() => setRefresh(n => n + 1)}>
                        <RefreshCw size={15} aria-hidden /> Refresh
                    </button>
                </div>
                <details className="text-xs leading-5 text-slate-600">
                    <summary className="cursor-pointer font-semibold">How these numbers work</summary>
                    <p className="mt-1">Only shoppers who allow analytics are counted. Each page visit can record one view and one click per section or banner slide. A view requires half a second on screen or a click. Click rate is the percentage of views with a click.</p>
                    <p className="mt-2">Orders placed in this period are credited to the last section clicked in the same tab within 30 minutes. This includes later cancellations and returns. A click can lead to multiple orders. Activity spans published revisions.</p>
                </details>
                <Report key={[shopKey, range, refresh].join(':')} range={range} />
            </div>}
    </BuilderDrawer>;
}
