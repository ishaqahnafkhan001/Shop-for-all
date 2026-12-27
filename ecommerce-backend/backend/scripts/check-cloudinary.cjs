'use strict';

const { randomUUID } = require('node:crypto');
const { Agent } = require('node:https');
const sharp = require('sharp');

const width = 32, height = 24;
const folder = 'sfa-checks/product-photos';

async function verifyDelivery(fetchImage, url) {
    const response = await fetchImage(url, { redirect: 'error', signal: AbortSignal.timeout(15000) });
    if (response.status !== 200 || response.headers.get('content-type')?.split(';')[0] !== 'image/webp') {
        await response.body?.cancel();
        return false;
    }
    const chunks = [];
    let bytes = 0;
    for await (const chunk of response.body) {
        bytes += chunk.length;
        if (bytes > 65536) return false;
        chunks.push(chunk);
    }
    const { info } = await sharp(Buffer.concat(chunks), { limitInputPixels: width * height })
        .toBuffer({ resolveWithObject: true });
    return info.format === 'webp' && info.width === width && info.height === height;
}

// The CLI deliberately has no dotenv fallback. Reject alternative SDK account
// and proxy settings before loading the SDK or doing any network I/O.
async function checkCloudinary(args, env, loadProvider, fetchImage, report) {
    const fail = message => { report(message); return false; };
    const mode = args[0];
    if (args.length !== 1 || !['--ping', '--sandbox-upload'].includes(mode)) {
        return fail('Choose exactly one of --ping or --sandbox-upload.');
    }
    const cloud = env.CLOUDINARY_CLOUD_NAME;
    if (!/^[a-zA-Z0-9_-]+$/.test(cloud || '') || !env.CLOUDINARY_API_KEY?.trim() || !env.CLOUDINARY_API_SECRET?.trim() ||
        env.CLOUDINARY_URL || env.CLOUDINARY_ACCOUNT_URL || env.CLOUDINARY_API_PROXY) {
        return fail('Provide only the explicit Cloudinary cloud name, API key and API secret.');
    }
    if (mode === '--sandbox-upload' && (env.NODE_ENV !== 'test' || env.SFA_CLOUDINARY_SANDBOX_CLOUD_NAME !== cloud)) {
        return fail('Uploads require NODE_ENV=test and the matching authorized SFA_CLOUDINARY_SANDBOX_CLOUD_NAME.');
    }
    const { cloudinary, uploadDraftProductImage } = loadProvider();
    const config = cloudinary.config({ hide_sensitive: true, debug: false });
    if (config.cloud_name !== cloud || config.api_key !== env.CLOUDINARY_API_KEY ||
        config.api_secret !== env.CLOUDINARY_API_SECRET) return fail('Cloudinary account configuration mismatch.');

    if (mode === '--ping') {
        const agent = new Agent();
        const deadline = setTimeout(() => agent.destroy(), 15000);
        try {
            const reply = await cloudinary.api.ping({ agent, timeout: 15000 });
            if (reply?.status !== 'ok') return fail('Cloudinary ping failed.');
            report('Cloudinary ping passed. No upload or deletion was attempted.');
            return true;
        } finally { clearTimeout(deadline); agent.destroy(); }
    }

    const buffer = await sharp({ create: { width, height, channels: 3, background: '#17735d' } }).png().toBuffer();
    const name = randomUUID();
    const id = folder + '/' + name;
    const reconcile = () => fail('Cloudinary outcome uncertain. Reconcile public ID ' + id + ' before retrying.');
    let result;
    try {
        result = await uploadDraftProductImage({ buffer, mimetype: 'image/png' }, {
            folder, public_id: name, overwrite: false, disable_promises: true
        }, () => report('Cloudinary sandbox check public ID ' + id));
        if (result?.public_id !== id || result.existing || result.overwritten ||
            result.resource_type !== 'image' || result.type !== 'upload' ||
            !Number.isSafeInteger(result.version) || result.version < 1 ||
            !cloudinary.utils.verify_api_response_signature(id, result.version, result.signature)) return reconcile();
    } catch { return reconcile(); }

    // Only a confirmed new upload can reach cleanup. Never follow an arbitrary
    // response URL or pass a provider-supplied identifier to destroy.
    let valid = false;
    try {
        const url = 'https://res.cloudinary.com/' + cloud + '/image/upload/v' + result.version + '/' + id + '.webp';
        valid = result.secure_url === url && result.format === 'webp' && result.width === width &&
            result.height === height && await verifyDelivery(fetchImage, url);
    } catch { /* A failed download still requires cleanup. */ }
    try {
        const deletion = await cloudinary.uploader.destroy(id, { type: 'upload', resource_type: 'image', timeout: 15000 });
        if (deletion?.result !== 'ok') return reconcile();
    } catch { return reconcile(); }
    if (!valid) return fail('Cloudinary photo verification failed. The sandbox upload was deleted.');
    report('Cloudinary sandbox upload, WebP delivery and deletion passed.');
    return true;
}

if (require.main === module) {
    checkCloudinary(process.argv.slice(2), process.env, () => require('../config/cloudinary'), fetch, console.log)
        .then(passed => { process.exitCode = passed ? 0 : 1; })
        .catch(() => { console.error('Cloudinary check failed.'); process.exitCode = 1; });
}
module.exports = { checkCloudinary };
