// The proxy only accepts multipart for customer returns. The API also
// checks its own budget because administrator clients reach it directly.
const MiB = 1024 * 1024;
let bytes = 0;
let requests = 0;
export function reserveUpload(request, path) {
    if (!/^\s*multipart\//i.test(request.headers.get('content-type') || '')) return null;
    if (request.method !== 'POST' || path.at(-1) !== 'returns') return { status: 415 };
    const raw = request.headers.get('content-length');
    if (!/^[1-9]\d*$/.test(raw) || request.headers.has('content-encoding') ||
        request.headers.has('transfer-encoding')) return { status: 411 };
    const size = Number(raw);
    if (!Number.isSafeInteger(size) || size > 64 * MiB) return { status: 413 };
    if (bytes + size > 128 * MiB || requests >= 4) return { status: 503 };
    bytes += size;
    requests++;
    let done = false;
    return {
        size: raw,
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(90000)]),
        release() {
            if (done) return;
            done = true;
            bytes -= size;
            requests--;
        }
    };
}
