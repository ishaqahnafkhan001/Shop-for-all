// Some browsers provide no MIME type for local WebP images. Sniff only
// supported signatures, then let both Image and the proof service decode it.
export async function artworkBlob(file, maxKB) {
    if (!file || !file.size || file.size > maxKB * 1024) {
        throw Error('Choose a PNG, JPEG or WebP up to ' + maxKB + ' KB.');
    }
    const bytes = new Uint8Array(await file.slice(0,12).arrayBuffer());
    const match = (...values) => values.every((value,i) => bytes[i] === value);
    let type;
    if (match(137,80,78,71,13,10,26,10)) type = 'image/png';
    else if (match(255,216,255)) type = 'image/jpeg';
    else if (match(82,73,70,70) && String.fromCharCode(...bytes.slice(8)) === 'WEBP') type = 'image/webp';
    if (!type || (file.type && file.type !== 'application/octet-stream' && file.type !== type)) {
        throw Error('Cannot read this image. Choose another file.');
    }
    return file.type === type ? file : file.slice(0,file.size,type);
}
