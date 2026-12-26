import { AnnotationMode, GlobalWorkerOptions, getDocument } from 'pdfjs-dist/build/pdf.mjs';
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

// This module is loaded only in the merchant dashboard after a file is chosen.
// No URL, form, annotation, attachment, action or PDF source goes to the API.
GlobalWorkerOptions.workerSrc = worker;

export async function rasterizeChapterPage(file, number) {
    if (!file || !/\.pdf$/i.test(file.name) || file.size > 12 * 1024 * 1024 ||
        !Number.isInteger(number) || number < 1 || number > 1000) {
        throw Error('Choose a PDF up to 12 MiB and enter a page number from 1 to 1,000.');
    }
    const data = new Uint8Array(await file.arrayBuffer());
    if (String.fromCharCode(...data.slice(0,5)) !== '%PDF-') throw Error('Choose a readable PDF.');
    const job = getDocument({
        data, disableRange:true, disableStream:true, disableAutoFetch:true, useWorkerFetch:false,
        enableXfa:false, stopAtErrors:true, maxImageSize:12_000_000, canvasMaxAreaInBytes:48_000_000,
        useWasm:false, disableFontFace:true
    });
    const canvas = document.createElement('canvas');
    let timer, render;
    try {
        const extract = async () => {
            const pdf = await job.promise;
            if (pdf.numPages > 1000 || number > pdf.numPages) throw Error('Select an existing page from a PDF with up to 1,000 pages.');
            const page = await pdf.getPage(number);
            const {width,height} = page.getViewport({scale:1});
            const scale = 1800 / Math.max(width,height);
            const viewport = page.getViewport({scale});
            if (![viewport.width,viewport.height].every(n=>Number.isFinite(n) && n>=120 && n<1801)) {
                throw Error('This page has an unsupported aspect ratio.');
            }
            canvas.width = Math.round(viewport.width);
            canvas.height = Math.round(viewport.height);
            render = page.render({ canvas, viewport, annotationMode:AnnotationMode.DISABLE, background:'#fff' });
            await render.promise;
            const text = await page.getTextContent();
            const transcript = text.items.map(item=>item.str || '').join(' ').trim().slice(0,1500);
            for (const quality of [.91,.8,.65]) {
                const src = canvas.toDataURL('image/webp',quality);
                if (src.startsWith('data:image/webp;base64,') && src.length<=699070) return {src,transcript};
            }
            throw Error('This page exceeds 512 KiB. Choose a simpler page or a text excerpt.');
        };
        const timeout = new Promise((_,reject)=>{
            timer=setTimeout(()=>reject(Error('This page took too long to process. Choose a simpler page.')),15000);
        });
        return await Promise.race([extract(),timeout]);
    } finally {
        clearTimeout(timer);
        render?.cancel();
        await job.destroy();
        canvas.width=canvas.height=0;
    }
}
