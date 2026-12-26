import { useEffect, useState } from 'react';
import API from '../../api/api';
import { downloadPrivateEvidence, readPrivateEvidence } from '../../api/privateEvidence';

async function grant(orderId, assetId) {
    const result = await API.get('/admin/orders/' + orderId + '/forma/' + assetId);
    return result.data.url;
}

function ProofImage({ orderId, assetId, name }) {
    const [src, setSrc] = useState('');
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
        let active = true, objectUrl;
        grant(orderId, assetId).then(readPrivateEvidence).then(blob => {
            if (!active) return;
            if (blob.type !== 'image/png') throw new Error();
            objectUrl = URL.createObjectURL(blob);
            setSrc(objectUrl);
        }).catch(() => { if (active) setSrc('error'); });
        return () => {
            active = false;
            if (objectUrl) URL.revokeObjectURL(objectUrl);
        };
    }, [orderId, assetId, attempt]);
    if (!src) return <span role="status">Loading private proof…</span>;
    if (src === 'error') return <button type="button" className="min-h-11 underline" onClick={() => {
        setSrc('');
        setAttempt(n => n + 1);
    }}>Retry private preview</button>;
    return <img src={src} alt={name + ' proof'} className="w-full bg-slate-200 object-contain" />;
}

function Download({ file, orderId, designId, index }) {
    const [status, setStatus] = useState('');
    const print = file.kind === 'production';
    const download = async () => {
        setStatus('fetching');
        try {
            const url = await grant(orderId, file.assetId);
            await downloadPrivateEvidence(url, ['print', designId, file.side, file.kind, index + 1].join('-'));
            setStatus('');
        } catch { setStatus('failed'); }
    };
    return <button type="button" className="mr-4 min-h-11 text-left font-semibold text-blue-800 underline"
        disabled={status === 'fetching'} onClick={download}>
        {status === 'failed' ? 'Retry ' : 'Download '}{print ? file.side + ' production PNG' : 'source image ' + (index + 1)}
    </button>;
}

export default function DesignFiles({ orderId, item }) {
    const design = item.selection?.design;
    if (!design?.files?.length) return <p role="alert">Production files unavailable. Contact support before printing.</p>;
    return <section className="my-3 break-words text-sm text-slate-900" aria-label="Production artwork">
        <p>Template revision {design.revision} · {item.quantity} × {item.sku || item.title}</p>
        {design.surfaces.map(s => {
            const files = design.files.filter(f => f.side === s.id);
            const preview = files.find(f => f.kind === 'preview');
            return <article key={s.id} className="mt-2 grid gap-3 border-t border-slate-300 pt-3 sm:grid-cols-[8rem_1fr]">
                <div>{preview && <ProofImage key={preview.assetId} orderId={orderId} assetId={preview.assetId} name={s.name} />}</div>
                <div>
                    <b>{s.name} · {s.widthMM} × {s.heightMM} mm</b>
                    <p>{s.width} × {s.height} px · {s.dpi} dpi · transparent PNG</p>
                    <ol className="list-decimal pl-5">
                        {design.layers.filter(l => l.side === s.id).map((l, i) => <li key={i}>
                            {l.type === 'text' ? '“' + l.text + '” · ' + l.font + ' · ' + l.color : 'Artwork'}
                            {' · '}{l.rotation}° · center {Math.round(l.x * 100)}%, {Math.round(l.y * 100)}%
                        </li>)}
                    </ol>
                    {files.filter(f => f.kind !== 'preview').map((file, index) =>
                        <Download key={file.assetId} {...{ file, index, orderId }} designId={design.resourceId} />)}
                </div>
            </article>;
        })}
    </section>;
}
