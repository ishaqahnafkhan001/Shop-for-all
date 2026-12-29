// Match the product image limit used by the backend's Cloudinary transformation.
const MAX_EDGE = 1200;
const MIN_BYTES_TO_OPTIMIZE = 512 * 1024;
const QUALITY = 0.86;
const PREPARE_TIMEOUT_MS = 20_000;
const extensions = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png' };

async function isAnimated(file) {
    if (file.type === 'image/webp') {
        const header = new Uint8Array(await file.slice(0, 21).arrayBuffer());
        const extended = String.fromCharCode(...header.subarray(12, 16)) === 'VP8X';
        return extended && Boolean(header[20] & 0x02);
    }
    if (file.type === 'image/png') {
        const png = new DataView(await file.arrayBuffer());
        // APNG carries acTL before the first image data chunk.
        for (let offset = 8; offset + 12 <= png.byteLength;) {
            const type = png.getUint32(offset + 4);
            if (type === 0x6163544c) return true; // acTL
            if (type === 0x49444154) break; // IDAT
            offset += png.getUint32(offset) + 12;
        }
    }
    return false;
}

const encode = (canvas, type) => new Promise(resolve => canvas.toBlob(resolve, type, QUALITY));

async function optimizeImage(file, { signal, onTimeout }) {
    if (file.size < MIN_BYTES_TO_OPTIMIZE || !Object.hasOwn(extensions, file.type)) return file;
    let timer, abort, url, image, canvas;
    // One budget for header inspection, decode and encode. A stuck browser
    // callback must not prevent the next photo from starting.
    const deadline = new Promise((_, reject) => {
        abort = () => reject(signal.reason);
        signal?.addEventListener('abort', abort, { once: true });
        timer = setTimeout(() => {
            reject(new Error('Photo preparation timed out.'));
            onTimeout?.(file);
        }, PREPARE_TIMEOUT_MS);
    });
    const wait = task => Promise.race([task, deadline]);
    try {
        if (await wait(isAnimated(file))) return file;
        url = URL.createObjectURL(file);
        canvas = document.createElement('canvas');
        image = new Image();
        image.src = url;
        await wait(image.decode());
        const { naturalWidth: width, naturalHeight: height } = image;
        if (!width || !height) return file;
        const scale = Math.min(1, MAX_EDGE / Math.max(width, height));
        canvas.width = Math.max(1, Math.round(width * scale));
        canvas.height = Math.max(1, Math.round(height * scale));
        const context = canvas.getContext('2d');
        if (!context) return file;
        context.imageSmoothingQuality = 'high';
        context.drawImage(image, 0, 0, canvas.width, canvas.height);

        let blob = await wait(encode(canvas, 'image/webp'));
        // Browsers can return PNG if the requested encoder is unavailable.
        if (blob?.type !== 'image/webp' && file.type === 'image/jpeg') blob = await wait(encode(canvas, 'image/jpeg'));
        if (!blob?.size || blob.size >= file.size || !Object.hasOwn(extensions, blob.type)) return file;
        const base = file.name.replace(/\.[^.]+$/, '');
        return new File([blob], `${base}.${extensions[blob.type]}`, { type: blob.type, lastModified: file.lastModified });
    } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', abort);
        image?.removeAttribute('src');
        if (canvas) canvas.width = canvas.height = 0;
        if (url) URL.revokeObjectURL(url);
    }
}

export async function optimizeProductImages(files, options = {}) {
    const prepared = [];
    // Decode one camera photo at a time to limit memory use on mobile.
    for (const file of files) {
        options.signal?.throwIfAborted();
        prepared.push(await optimizeImage(file, options).catch(() => file));
        options.signal?.throwIfAborted();
    }
    return prepared;
}

// The product gallery accepts larger originals than the AI multipart endpoint.
// The optimizer keeps originals on timeout, unsupported animation or decode failure.
export async function prepareProductAiImages(files, { signal } = {}) {
    const prepared = await optimizeProductImages(files, { signal });
    const oversized = prepared.find(file => file.size > 5 * 1024 * 1024);
    if (oversized) {
        throw new Error(`AI needs photos of 5 MiB or smaller. Resize or replace “${oversized.name}”, or move it outside the first three photos used by AI (cover first).`);
    }
    return prepared;
}
