import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import API from '../../../../api/api';

const base = '/store-builder/admin/chapter-pages';
const input = 'min-h-11 min-w-0 w-full rounded-lg border border-slate-300 bg-white p-2 text-slate-950';
const button = 'min-h-11 rounded-lg border border-slate-300 px-3 font-semibold hover:bg-slate-50 disabled:opacity-50';

function UploadedPage({page, index, remove}) {
    const [src, show] = useState('');
    useEffect(() => {
        let active = true;
        API.get(base+'/'+page.id).then(({data})=>{ if (active) show(data.src); })
            .catch(()=>{ if (active) show('unavailable'); });
        return () => { active = false; };
    },[page.id]);
    return <div className="grid min-w-0 grid-cols-[5rem_minmax(0,1fr)] gap-3 border-t border-slate-200 py-2">
        {src && src !== 'unavailable' ? <img className="h-28 w-full object-contain" src={src} alt={page.alt}/> :
            <span>{src?'Unavailable':'Loading…'}</span>}
        <div>
            <p>Sample page {index+1}</p>
            <p className="my-1 line-clamp-3 text-sm">{page.alt}</p>
            <button className={button} type="button" onClick={remove}>Withdraw page {index+1} on publish</button>
        </div>
    </div>;
}

export default function ChapterPages({row, value, set}) {
    const [file, choose] = useState(null);
    const [number, select] = useState('1');
    const [preview, display] = useState('');
    const [alt, describe] = useState('');
    const [approved, approve] = useState(false);
    const [error, warn] = useState('');
    const [busy, work] = useState('');
    const latest = useRef(null);
    useLayoutEffect(() => {
        latest.current={value,set};
        return () => {latest.current=null;};
    });
    const clear = () => { display('');describe('');approve(false);warn(''); };
    const inspect = async () => {
        work('Rendering this page locally…');
        clear();
        try {
            const {rasterizeChapterPage} = await import('./rasterizeChapterPage');
            const {src,transcript} = await rasterizeChapterPage(file,Number(number));
            display(src);
            describe(transcript);
        } catch (e) { warn(e.name === 'Error' ? e.message : 'Use a readable, unlocked PDF with embedded fonts.'); }
        finally {work('');}
    };
    const add = async () => {
        work('Saving selected page…');
        warn('');
        try {
            const {data}=await API.post(base,{productId:row.productId,recordId:row.id,src:preview,approved});
            if (latest.current) {
                latest.current.set([...latest.current.value,{id:data.id,alt:alt.trim()}]);
                clear();
                select(String(Number(number)+1));
            }
        } catch (e) {warn(e.response?.data?.error || 'Page upload failed. Check your access and retry.');}
        finally {work('');}
    };
    return <fieldset className="grid min-w-0 gap-3 rounded-xl border border-slate-300 p-3">
        <legend className="px-1 font-semibold">Fixed-layout sample · {value.length} / 4</legend>
        <p>Only approved page images become public. Removing a published page withdraws it permanently on the next publish. Earlier revisions cannot restore it.</p>
        {value.map((page,i)=><UploadedPage key={page.id} page={page} index={i}
            remove={()=>set(value.filter(p=>p.id!==page.id))}/>)}
        {!row.productId ? <p>Choose a product first.</p> : row.sample?.trim() ?
            <p>Clear the text excerpt to use fixed pages instead.</p> :
            value.length<4 && <fieldset disabled={!!busy} className="grid min-w-0 gap-3">
                <p>Choose one authorized PDF page at a time. The source stays on this device. Use an unlocked file with embedded fonts, up to 12 MiB and 1,000 pages. Publish within seven days of upload.</p>
                <label className="min-w-0 font-semibold">Local PDF
                    <input type="file" className={input} accept="application/pdf,.pdf" onChange={e=>{clear();choose(e.target.files[0]);}}/>
                </label>
                <label>PDF page number
                    <input type="number" min={1} max={1000} step={1} value={number} className={input}
                        onChange={e=>{clear();select(e.target.value);}}/>
                </label>
                <button type="button" disabled={!file} className={button} onClick={inspect}>Preview PDF page</button>
                {preview && <>
                    <img src={preview} alt={'Local preview of PDF page '+number} className="mx-auto max-h-[55vh] max-w-full object-contain"/>
                    <label>Accessible transcript or description
                        <textarea className={input} value={alt} maxLength={1500} rows={4} onChange={e=>describe(e.target.value)}/>
                    </label>
                    <label className="flex min-h-11 items-center gap-3"><input type="checkbox" className="size-5 shrink-0"
                        checked={approved} onChange={e=>approve(e.target.checked)}/>
                        I checked this image and transcript and have permission to publish this page as a sample.
                    </label>
                    <button type="button" className={button} disabled={!approved || !alt.trim()} onClick={add}>Upload approved page</button>
                </>}
            </fieldset>}
        {busy && <p role="status">{busy}</p>}
        {error && <p role="alert" className="text-rose-800">{error}</p>}
    </fieldset>;
}
