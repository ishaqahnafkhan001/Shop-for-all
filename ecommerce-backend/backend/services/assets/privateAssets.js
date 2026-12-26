'use strict';

const crypto = require('node:crypto');
const sharp = require('sharp');
const Asset = require('../../models/PrivateAsset');
const { material } = require('../identity/keys');
const { current, permits } = require('../identity/access');
const { PLATFORM_ROLES } = require('../../config/platformPermissions');
const { hasSupportPermission } = require('../../middlewares/supportAuth');
const { RECENT_AUTH_MAX_AGE_MS } = require('../../middlewares/platformAuthorization');

const deny = () => { throw Object.assign(Error('Evidence unavailable'), { status: 403, statusCode: 403 }); };
const invalid = () => { throw Object.assign(Error('Unsupported evidence content'), { status: 400, statusCode: 400 }); };
const matches = (a,b) => !!a && !!b && String(a) === String(b);
const keys = purpose => material('SFA_ASSET_KEYS', purpose);
const hexId = value => /^[a-f0-9]{24}$/.test(String(value));
const scope = ({ shopId, resourceId, purpose }) => {
    if (!hexId(shopId) || !hexId(resourceId) ||
        !['verification','payment','support','support-internal','return','artwork'].includes(purpose)) deny();
    return { shop_id: shopId, resourceId, purpose };
};

async function validate(file, purpose) {
    const data = file?.buffer;
    const mime = file?.mimetype;
    const video = mime === 'video/mp4';
    const maxMB = purpose === 'artwork' ? 12 : video ? 15 : 5;
    if (!Buffer.isBuffer(data) || !data.length || data.length > maxMB * 1024 * 1024) invalid();
    if (video && purpose === 'return') {
        // Only bounded, self-contained MP4 boxes. Serve as an attachment.
        let offset = 0, count = 0;
        const boxes = new Set();
        while (offset < data.length) {
            if (offset + 8 > data.length || ++count > 1024) invalid();
            const size = data.readUInt32BE(offset);
            const box = data.toString('latin1', offset + 4, offset + 8);
            if (size < 8 || offset + size > data.length || (!offset && box !== 'ftyp')) invalid();
            if (box === 'ftyp' && (size < 16 || !/^(isom|mp4[12]|avc1|iso[2-6])$/.test(data.toString('latin1', offset + 8, offset + 12)))) invalid();
            if (size > 8) boxes.add(box);
            offset += size;
        }
        if (!boxes.has('moov') || !boxes.has('mdat')) invalid();
    } else if (mime === 'application/pdf' && ['payment','support','support-internal'].includes(purpose)) {
        const body = data.toString('latin1');
        if (!/^%PDF-[12]\.\d/.test(body) || !/%%EOF\s*$/.test(body) || !body.includes('startxref') ||
            /\/(?:JS|JavaScript|Launch|EmbeddedFile|OpenAction|RichMedia|XFA|Encrypt)\b/i.test(body)) invalid();
    } else {
        if (!['image/jpeg','image/png','image/webp'].includes(mime)) invalid();
        try {
            const image = sharp(data, { limitInputPixels: 16000000, failOn: 'warning' });
            const meta = await image.metadata();
            if ('image/' + meta.format !== mime || (meta.pages || 1) !== 1) invalid();
            await image.resize(16,16).raw().toBuffer();
        } catch { invalid(); }
    }
}

function aad(row) {
    return Buffer.from(JSON.stringify(['private-v1',row._id,row.shop_id,row.resourceId,row.ownerId,
        row.purpose,row.mime,row.provider,row.classification,row.operations,row.retention,row.keyId]));
}
function encrypt(row, bytes, key) {
    const nonce = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, nonce);
    cipher.setAAD(aad(row));
    const payload = Buffer.concat([cipher.update(bytes), cipher.final()]);
    return Buffer.concat([nonce, cipher.getAuthTag(), payload]);
}
function decrypt(row) {
    const key = keys('private-content').find(item => item.id === row.keyId);
    if (!key || !row.sealed) deny();
    const box = row.sealed;
    const cipher = crypto.createDecipheriv('aes-256-gcm', key.key, box.subarray(0,12));
    cipher.setAAD(aad(row));
    cipher.setAuthTag(box.subarray(12,28));
    return Buffer.concat([cipher.update(box.subarray(28)), cipher.final()]);
}

async function authorize(req, row, write) {
    const actor = current(req);
    const shop = row.shop_id;
    if (write && row.purpose === 'return' && req.orderAccess?.orderId &&
        matches(req.orderAccess.shopId,shop) && matches(req.orderAccess.ownerId,row.ownerId)) return;
    if (!actor) deny();
    const vendor = capability => permits(req, { roles: ['VendorAdmin','VendorStaff'], capability, resourceShop: shop });
    const owner = permits(req, { roles: ['VendorAdmin'], resourceShop: shop });
    const platform = capability => permits(req, { platform: true, roles: PLATFORM_ROLES, capability, recent: RECENT_AUTH_MAX_AGE_MS });
    switch (row.purpose) {
        case 'verification':
            if (owner || (!write && platform('compliance.documents.view'))) return;
            break;
        case 'payment':
            if ((write && owner) || (!write && platform('billing.payments.review'))) return;
            break;
        case 'return':
            if (vendor('returns')) return;
            break;
        case 'artwork':
            if (!write && vendor('orders')) return;
            break;
        case 'support':
        case 'support-internal': {
            const ticket = await require('../../models/SupportTicket').findOne({ _id: row.resourceId, shop_id: shop })
                .select('assignedTo createdByUserId').lean();
            if (row.purpose === 'support' && vendor() &&
                (owner || (write && !ticket) || matches(ticket?.createdByUserId, actor.id))) return;
            const can = permission => hasSupportPermission(actor.role, 'support.tickets.' + permission);
            if (ticket && !actor.shopId && (can('readAll') || (can('readAssigned') && matches(ticket.assignedTo, actor.id))) &&
                (row.purpose !== 'support-internal' || can('internalNote')) && (!write || can('reply'))) return;
            break;
        }
    }
    deny();
}

// The resource and its registry records must be visible in one transaction.
// Never trust a submitted asset ID as proof of reference.
async function referenced(row, session = null) {
    const shop_id = row.shop_id, _id = row.resourceId, id = String(row._id);
    let query;
    if (row.purpose === 'artwork') {
        if (!row.fulfillmentOrder) return false;
        return !!await require('../../models/Order').exists({
            _id: row.fulfillmentOrder, shop_id, isDeleted: { $ne: true },
            items: { $elemMatch: {
                'selection.kind': 'forma',
                'selection.design.resourceId': String(_id),
                'selection.design.files.assetId': id
            } }
        }).session(session);
    }
    if (row.purpose === 'verification') query = require('../../models/VendorVerification').exists({
        _id, shop_id, $or: [{ 'nidDocuments.front.assetId': id }, { 'nidDocuments.back.assetId': id }]
    });
    else if (row.purpose === 'return') query = require('../../models/ReturnRequest').exists({
        _id, shop_id, isDeleted: { $ne: true }, customer_id: row.ownerId,
        $or: [{ 'proof.images.assetId': id }, { 'proof.video.assetId': id }]
    });
    else if (row.purpose === 'payment') query = require('../../models/PaymentTransaction').exists({
        _id, shopId: shop_id, screenshotAssetId: id
    });
    else {
        if (!await require('../../models/SupportTicket').exists({ _id, shop_id }).session(session)) return false;
        const internal = [{ isInternalNote: true }, { messageType: 'internal_note' }];
        query = require('../../models/SupportMessage').exists({ ticketId: _id, 'attachments.assetId': id,
            ...(row.purpose === 'support-internal' ? { $or: internal } : { $nor: internal }) });
    }
    return !!await query.session(session);
}

async function stage(options) {
    const { req, file, ownerId = current(req)?.id } = options;
    if (!hexId(ownerId)) deny();
    const fields = { ...scope(options), ownerId };
    await authorize(req, fields, true);
    return persistStaged(fields, file);
}

// This entry point is internal to the proof generator. Its shop is resolved by
// tenant middleware and its resource ID is generated on the server. A guest
// receives a signed manifest, never an asset grant or a read credential.
async function stageArtwork({ shopId, resourceId, file }) {
    return persistStaged({ ...scope({ shopId, resourceId, purpose: 'artwork' }), ownerId: resourceId }, file);
}

async function persistStaged(fields, file) {
    await validate(file, fields.purpose);
    const [{ id, key }] = keys('private-content');
    const row = new Asset({ ...fields, mime:file.mimetype, keyId:id, state:'staged',
        stagedUntil: new Date(Date.now() + 30 * 60000) });
    row.sealed = encrypt(row, file.buffer, key);
    await row.save({ w: 'majority' });
    return String(row._id);
}

async function commit(options) {
    const { assetIds, session } = options;
    if (!session?.inTransaction() || !assetIds.length || assetIds.length > 6) deny();
    for (const _id of assetIds) {
        const match = { ...scope(options), _id, state:'staged', stagedUntil: { $gt: new Date() } };
        const query = Asset.findOne(match).session(session);
        if (options.purpose === 'artwork') query.select('+sealed');
        const asset = await query;
        if (!asset) deny();
        const update = { state:'committed' };
        if (asset.purpose === 'artwork') {
            if (!hexId(options.orderId)) deny();
            // Verify every staged original and export before accepting the
            // order. A missing key or corrupt file aborts the same transaction.
            try {
                const digest = crypto.createHash('sha256').update(decrypt(asset)).digest('hex');
                if (digest !== options.artworkHashes?.get(String(_id))) deny();
            } catch {
                throw Object.assign(Error('Reopen and review this design.'), { code: 'DESIGN_EXPIRED' });
            }
            update.fulfillmentOrder = asset.fulfillmentOrder = options.orderId;
        }
        if (!await referenced(asset,session)) deny();
        if (!(await Asset.updateOne(match, { $set: update }, { session })).modifiedCount) deny();
    }
}

async function abandon(assetIds) {
    for (const _id of assetIds) {
        const row = await Asset.findOne({ _id, state: 'staged' });
        if (!row || await referenced(row)) continue;
        await Asset.updateOne({ _id, state: 'staged' }, { $set: { state: 'abandoned' }, $unset: { sealed: 1 } });
    }
}
async function sweep() {
    const rows = await Asset.find({ state:'staged', stagedUntil: { $lte: new Date() } }).limit(25).select('_id').lean();
    await abandon(rows.map(r => r._id));
    return rows.length;
}
async function revoke(options) {
    return Asset.updateOne({ ...scope(options), _id: options.assetId, state:'committed' },
        { $set:{ state:'revoked' }, $inc:{ revision:1 } });
}

function signature(key, req, row, expires) {
    const actor = current(req);
    if (!actor?.sessionId) deny();
    return crypto.createHmac('sha256',key).update(aad(row))
        .update(JSON.stringify([actor.id, actor.sessionId, row.revision, expires])).digest('hex');
}
async function readContent(row) {
    const payload = await Asset.findOne({ _id: row._id, revision: row.revision, state: 'committed' }).select('+sealed');
    if (!payload || !aad(row).equals(aad(payload))) deny();
    const data = decrypt(payload);
    if (row.purpose === 'payment' && !await require('../billing/paymentProof').matchesPaymentProof(row, data)) deny();
    return data;
}

async function issue(options) {
    const { req, assetId } = options;
    if (!hexId(assetId)) deny();
    const row = await Asset.findOne({ ...scope(options), _id: assetId, state:'committed' });
    if (!row) deny();
    await authorize(req,row,false);
    if (!await referenced(row) || !keys('private-content').some(entry => entry.id === row.keyId)) deny();
    if (row.purpose === 'payment') {
        try { await readContent(row); } catch { deny(); }
    }
    const [{ id, key }] = keys('private-grant');
    const expires = Date.now() + 60000;
    const token = [id,row._id,expires,signature(key,req,row,expires)].join('.');
    return { url: '/api/auth/private-assets/' + token, expiresAt: new Date(expires) };
}
async function serve(req,res) {
    res.set({ 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy': "default-src 'none'; sandbox", 'X-Content-Type-Options': 'nosniff' });
    try {
        const match = /^([\w-]{1,24})\.([a-f0-9]{24})\.(\d{13})\.([a-f0-9]{64})$/.exec(req.params.token);
        if (!match) deny();
        const [,keyId,_id,time,claim] = match;
        const expires = Number(time);
        const entry = keys('private-grant').find(item => item.id === keyId);
        if (!entry || expires <= Date.now() || expires > Date.now() + 60000) deny();
        const row = await Asset.findOne({ _id, state:'committed' });
        if (!row || !crypto.timingSafeEqual(Buffer.from(claim), Buffer.from(signature(entry.key,req,row,expires)))) deny();
        await authorize(req,row,false);
        if (!await referenced(row)) deny();
        const data = await readContent(row);
        if (expires <= Date.now()) deny();
        res.set('Content-Disposition','attachment; filename="evidence"');
        return res.type(row.mime).send(data);
    } catch {
        return res.status(404).json({ error:'Evidence unavailable' });
    }
}

module.exports = { stage, stageArtwork, commit, abandon, sweep, revoke, issue, serve };
