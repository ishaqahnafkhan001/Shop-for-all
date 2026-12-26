'use strict';

// Node's HTTP parser enforces this byte count on the wire. Reject unknown
// multipart sizes before any route can allocate Multer buffers.
const MiB = 1024 * 1024;
function uploadAdmission({ maxBytes = 176 * MiB, poolBytes = 192 * MiB, concurrent = 4, readMs = 90000 } = {}) {
    let bytes = 0;
    let pending = 0;
    return (req, res, next) => {
        if (!/^\s*multipart\//i.test(req.headers['content-type'] || '')) return next();
        const raw = req.headers['content-length'];
        const size = Number(raw);
        const deny = status => res.status(status).set('Connection', 'close').json({
            success: false, code: 'UPLOAD_UNAVAILABLE', requestId: req.id, error: 'Check the upload size or try again later.'
        });
        if (!/^[1-9]\d*$/.test(raw) || req.headers['transfer-encoding'] || req.headers['content-encoding']) return deny(411);
        if (!Number.isSafeInteger(size) || size > maxBytes) return deny(413);
        if (pending >= concurrent || bytes + size > poolBytes) return deny(503);
        pending++;
        bytes += size;
        let released = false;
        const timer = setTimeout(() => {
            if (!req.complete && !req.destroyed) req.destroy();
        }, readMs);
        timer.unref();
        const done = () => {
            if (released) return;
            released = true;
            clearTimeout(timer);
            bytes -= size;
            pending--;
        };
        res.once('finish', done);
        res.once('close', done);
        next();
    };
}

// Keep the provider budget even after the client disconnects. Never retry an
// upload here. A product submission must reconcile the original intent.
function uploadStream(send, { maxStreams = 18, maxBytes = 192 * MiB, timeout = 120000 } = {}) {
    let streams = 0;
    let bytes = 0;
    return (buffer, options) => new Promise((resolve, reject) => {
        if (streams >= maxStreams || bytes + buffer.length > maxBytes) {
            reject(Error('Upload capacity reached'));
            return;
        }
        streams++;
        bytes += buffer.length;
        let stream, settled = false;
        const finish = (error, result) => {
            if (settled) return;
            settled = true;
            clearTimeout(deadline);
            streams--;
            bytes -= buffer.length;
            if (error) reject(error);
            else resolve(result);
        };
        const deadline = setTimeout(() => {
            finish(Error('Upload outcome uncertain'));
            stream?.destroy?.();
        }, timeout);
        try {
            stream = send({ ...options, timeout }, finish);
            stream.once('error', finish);
            stream.end(buffer);
        } catch (error) {
            finish(error);
        }
    });
}

module.exports = { uploadAdmission, uploadStream };
