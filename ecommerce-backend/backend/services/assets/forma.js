'use strict';

const boundedTransaction = require('../boundedTransaction');
const mongoose = require('mongoose');
const { timingSafeEqual, createHash } = require('node:crypto');
const { mac, candidates, material } = require('../identity/keys');
const { authorizeSale } = require('../billing/orderAccess');
const { createWindow } = require('../checkout/checkoutWindow');
const { buildPublicProductQuery } = require('../products/publicProductQueryService');
const Shop = require('../../models/Shop');
const Product = require('../../models/Product');
const Asset = require('../../models/PrivateAsset');
const assets = require('./privateAssets');
const { renderArtwork } = require('./printArtwork');
const { applyBrandingToPublicTheme } = require('@scaleup/storefront-theme');

const jobs = createWindow(2, 4);
const id = value => typeof value === 'string' && /^[a-f0-9]{24}$/.test(value);
const key = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,120}$/.test(value);
const invalid = () => { throw Object.assign(Error('Invalid design'), { code: 'INVALID_CHECKOUT' }); };
const expired = () => { throw Object.assign(Error('Reopen and review this design.'), { code: 'DESIGN_EXPIRED' }); };
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const sealInput = (shopId, template, groupId, design) => JSON.stringify([
    'forma-v1', String(shopId), template, groupId, design
]);

async function lookup(shopId, { productId, variantId, recordId, groupId }) {
    if (!id(productId) || !id(variantId) || !key(recordId) || !key(groupId)) invalid();
    return boundedTransaction(mongoose.connection, async session => {
        const access = await authorizeSale(shopId, session);
        if (!access.permitsSelections(shopId, session)) throw Object.assign(Error(), { code: 'SELECTION_RESTRICTED' });
        const shop = await Shop.findOne({ _id:shopId, 'theme.presentationVariant':'forma' })
            .select('theme.studio.forma theme.hero branding.heroHidden').session(session).lean();
        if (!shop) invalid();
        const theme = applyBrandingToPublicTheme({theme:shop.theme, branding:shop.branding, storeBuilderEnabled:true});
        if (theme.hero?.hidden) invalid();
        const template = theme.studio?.forma?.records?.find(r => r.id === recordId);
        if (!template || template.productId !== productId ||
            (template.variantIds?.length && !template.variantIds.includes(variantId))) invalid();
        const product = await Product.exists(buildPublicProductQuery(shopId, {
            _id: productId, variants: { $elemMatch: {
                _id: variantId, isActive: { $ne: false }, status: { $ne: 'archived' }, stock: { $gt: 0 }
            } }
        })).session(session);
        if (!product) invalid();
        return template;
    }, { readConcern: { level: 'snapshot' }, timeoutMS: 5000 });
}

// Stage all originals, print files and thumbnails before offering a proof.
// No artwork bytes, grant URLs, or customer-written HTML enter order snapshots.
async function stageProof(shopId, template, { productId, variantId, layers, groupId }) {
    const artwork = await renderArtwork(template, layers);
    const resourceId = String(new mongoose.Types.ObjectId());
    const design = {
        version: 1, resourceId, productId, variantId, revision: template.revision,
        fee: artwork.fee, surfaces: artwork.surfaces, layers: artwork.layers, files: [],
        expiresAt: Date.now() + 29 * 60 * 1000
    };
    const previews = [];
    try {
        for (const { bytes, ...info } of artwork.files) {
            const assetId = await assets.stageArtwork({
                shopId, resourceId, file: { buffer: bytes, mimetype: info.mime }
            });
            design.files.push({ ...info, sha256: digest(bytes), assetId });
            if (info.kind === 'preview') previews.push({ side: info.side, src: 'data:image/png;base64,' + bytes.toString('base64') });
        }
        return { design, proof: mac('forma-proof', sealInput(shopId, template, groupId, design)), fee: artwork.fee, previews };
    } catch (error) {
        // The normal expiry sweep also handles interrupted connections.
        await assets.abandon(design.files.map(f => f.assetId)).catch(() => {});
        throw error;
    }
}

async function proofHandler(req, res) {
    res.set('Cache-Control', 'private, no-store');
    let release;
    try {
        if (!req.is('application/json') || !req.body || req.bodyFieldsRemoved) invalid();
        release = await jobs.acquire(res, Date.now() + 4000);
        const template = await lookup(req.tenantId, req.body);
        const result = await stageProof(req.tenantId, template, req.body);
        res.status(200).json(result);
    } catch (e) {
        if (res.destroyed) return;
        if (e.code === 'ARTWORK_INVALID') return res.status(400).json({ error: e.message });
        if (e.code === 'INVALID_CHECKOUT') return res.status(400).json({ error: 'Select an available variant and print template.' });
        if (['SUBSCRIPTION_INACTIVE','SELECTION_RESTRICTED'].includes(e.code)) {
            return res.status(403).json({ error: 'Custom printing is unavailable for this shop.' });
        }
        res.status(503).json({ error: 'Unable to prepare or save production files. Keep your draft and retry the proof.' });
    } finally { release?.(); }
}

// Proofs bind the exact template (including fees), group, shop, variant,
// instructions and asset IDs. Any change requires new explicit approval.
async function verifyDesign({ shopId, session, productId, variantId, selection, template }) {
    const { design, proof, groupId } = selection;
    if (selection.kind !== 'forma' || selection.role !== 'design' || !key(groupId) || !template ||
        selection.recordId !== template.id || !id(design?.resourceId) || design.productId !== String(productId) ||
        template.productId !== design.productId || design.variantId !== String(variantId) ||
        typeof proof !== 'string' || !/^[a-f0-9]{64}$/.test(proof)) invalid();
    const seals = candidates('forma-proof', sealInput(shopId, template, groupId, design));
    if (!seals.some(s => timingSafeEqual(Buffer.from(s), Buffer.from(proof))) || design.expiresAt <= Date.now()) expired();
    const availableKeys = material('SFA_ASSET_KEYS', 'private-content').map(k => k.id);
    const n = await Asset.countDocuments({
        _id: { $in: design.files.map(f => f.assetId) }, shop_id: shopId, resourceId: design.resourceId,
        ownerId: design.resourceId, purpose: 'artwork', state: 'staged', stagedUntil: { $gt: new Date() },
        keyId: { $in: availableKeys }, sealed: { $type: 'binData' }
    }).session(session);
    if (n !== design.files.length) expired();
    return { design, fee: design.fee };
}

async function commitDesigns({ shopId, session, items, orderId }) {
    for (const item of items) {
        if (item.selection?.kind !== 'forma') continue;
        const { resourceId, files } = item.selection.design;
        await assets.commit({
            shopId, resourceId, orderId, session, purpose: 'artwork', assetIds: files.map(f => f.assetId),
            artworkHashes: new Map(files.map(f => [f.assetId, f.sha256]))
        });
    }
}

// issue() and serve() recheck the bound merchant, permission, session, tenant,
// parent order, artwork reference and revocation before allowing the download.
async function grantHandler(req, res) {
    res.set('Cache-Control', 'private, no-store');
    try {
        const { id: orderId, assetId } = req.params;
        const shopId = req.tenantId;
        if (!id(orderId) || !id(assetId) || !shopId) invalid();
        const asset = await Asset.findOne({
            _id: assetId, shop_id: shopId, purpose: 'artwork', state: 'committed', fulfillmentOrder: orderId
        }).select('resourceId').lean();
        if (!asset) invalid();
        const grant = await assets.issue({ req, shopId, purpose: 'artwork', resourceId: asset.resourceId, assetId });
        res.json(grant);
    } catch {
        res.status(404).json({ error: 'Production file unavailable.' });
    }
}

module.exports = { proofHandler, grantHandler, verifyDesign, commitDesigns };
