// Match the product image limit used by the backend's Cloudinary transformation.
const MAX_EDGE = 1200;
const MIN_BYTES_TO_OPTIMIZE = 512 * 1024;
const QUALITY = 0.86;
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

async function optimizeImage(file) {
    if (file.size < MIN_BYTES_TO_OPTIMIZE || !Object.hasOwn(extensions, file.type) || await isAnimated(file)) return file;
    const url = URL.createObjectURL(file);
    const canvas = document.createElement('canvas');
    try {
        const image = new Image();
        image.src = url;
        await image.decode();
        const { naturalWidth: width, naturalHeight: height } = image;
        if (!width || !height) return file;
        const scale = Math.min(1, MAX_EDGE / Math.max(width, height));
        canvas.width = Math.max(1, Math.round(width * scale));
        canvas.height = Math.max(1, Math.round(height * scale));
        const context = canvas.getContext('2d');
        if (!context) return file;
        context.imageSmoothingQuality = 'high';
        context.drawImage(image, 0, 0, canvas.width, canvas.height);

        let blob = await encode(canvas, 'image/webp');
        // Browsers can return PNG if the requested encoder is unavailable.
        if (blob?.type !== 'image/webp' && file.type === 'image/jpeg') blob = await encode(canvas, 'image/jpeg');
        if (!blob?.size || blob.size >= file.size || !Object.hasOwn(extensions, blob.type)) return file;
        const base = file.name.replace(/\.[^.]+$/, '');
        return new File([blob], `${base}.${extensions[blob.type]}`, { type: blob.type, lastModified: file.lastModified });
    } finally {
        canvas.width = canvas.height = 0;
        URL.revokeObjectURL(url);
    }
}

export async function optimizeProductImages(files) {
    const prepared = [];
    // Decode one camera photo at a time to limit memory use on mobile.
    for (const file of files) prepared.push(await optimizeImage(file).catch(() => file));
    return prepared;
}
