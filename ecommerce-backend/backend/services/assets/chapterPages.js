'use strict';

const boundedTransaction = require('../boundedTransaction');
const mongoose = require('mongoose');
const sharp = require('sharp');
const { hasChapterStorage } = require('../../config/db');
const Page = require('../../models/ChapterPage');
const Shop = require('../../models/Shop');
const { publishedChapterIds } = require('../products/publicChapter');
const { authorizeSale } = require('../billing/orderAccess');

const day = 86400000;
const oid = id => typeof id === 'string' && /^[0-9a-f]{24}$/.test(id);
const available = (shopId, at = new Date()) => ({
    shop_id: shopId, withdrawnAt: null,
    $or: [{ expiresAt: null }, { expiresAt: { $gt: at } }]
});
const invalid = () => Object.assign(new Error('Choose authorized sample pages for this book from this store.'), {
    statusCode: 400, code: 'INVALID_CHAPTER_PAGE'
});
const missing = res => res.status(404).json({ error: 'Sample page unavailable.' });
const pageResponse = (res, page) => res.json({ src: 'data:image/webp;base64,' + page.image.toString('base64') });
const bindings = theme => (theme?.studio?.chapter?.records || []).flatMap(row =>
    (row.pages || []).map(p => ({ _id:p.id, productId:row.productId, recordId:row.id })));

async function sanitizePage(input) {
    const data = typeof input === 'string' && /^data:image\/webp;base64,([a-zA-Z0-9+/]{4,699052}={0,2})$/.exec(input);
    if (!data) throw invalid();
    const bytes = Buffer.from(data[1], 'base64');
    if (bytes.length > 512 * 1024 || bytes.toString('base64') !== data[1] ||
        bytes.toString('latin1',0,4) !== 'RIFF' || bytes.toString('latin1',8,12) !== 'WEBP') throw invalid();
    const source = sharp(bytes, { limitInputPixels: 3_240_000, failOn:'warning' });
    const info = await source.metadata();
    if (info.format !== 'webp' || (info.pages || 1) !== 1 ||
        Math.min(info.width, info.height) < 120 || Math.max(info.width,info.height) > 1800) throw invalid();
    const image = await source.autoOrient().flatten({ background:'#ffffff' }).webp({ quality:90 }).toBuffer();
    if (image.length > 512 * 1024) throw invalid();
    return image;
}

async function upload(req, res) {
    res.set('Cache-Control','private, no-store');
    const shopId = req.tenantId || req.user?.shop_id;
    const { productId, recordId, src, approved } = req.body || {};
    if (!shopId || req.planAccess?.storeBuilderAccess !== 'full') return missing(res);
    if (!hasChapterStorage()) {
        return res.status(503).json({ code:'CHAPTER_STORAGE_UNAVAILABLE',
            error:'Use a text excerpt until this development database is upgraded to schema 012 for page expiry.' });
    }
    let image;
    try {
        if (!req.is('application/json') || approved !== true || !oid(productId) ||
            typeof recordId !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(recordId) ||
            !(await publishedChapterIds(shopId,[{productId}])).length) throw invalid();
        image = await sanitizePage(src);
    } catch {
        return res.status(400).json({ error:'Select a published book and approve one readable sample page up to 512 KiB.' });
    }
    if (await Page.countDocuments(available(shopId)) >= 320) {
        return res.status(409).json({error:'Page storage is full. Withdraw unused pages or wait for unused uploads to expire.'});
    }
    const page = await Page.create({ shop_id:shopId, productId, recordId, image,
        approvedBy:req.user._id, expiresAt:new Date(Date.now() + 7 * day) });
    return res.status(201).json({id:String(page._id)});
}

async function readPreview(req,res) {
    res.set('Cache-Control','private, no-store');
    const shopId = req.tenantId || req.user?.shop_id;
    if (!shopId || req.planAccess?.storeBuilderAccess !== 'full' || !oid(req.params.id)) return missing(res);
    const page = await Page.findOne({...available(shopId),_id:req.params.id}).select('+image');
    return page ? pageResponse(res,page) : missing(res);
}

async function readPublished(req,res) {
    res.set('Cache-Control','private, no-store');
    const shopId = req.tenantId;
    if (!shopId || !oid(req.params.id)) return missing(res);
    try {
        const page = await boundedTransaction(mongoose.connection, async session => {
            const access = await authorizeSale(shopId, session);
            if (!access.permitsSelections(shopId,session)) return null;
            const shop = await Shop.findOne({_id:shopId,'theme.presentationVariant':'chapter'})
                .select('theme.studio.chapter.records').session(session).lean();
            const ref = bindings(shop?.theme).find(r => r._id === req.params.id);
            if (!ref || !(await publishedChapterIds(shopId,[ref],session)).length) return null;
            return Page.findOne({...available(shopId), ...ref, publishedAt:{$ne:null}}).select('+image').session(session);
        }, {readConcern:{level:'snapshot'},timeoutMS:5000});
        return page ? pageResponse(res,page) : missing(res);
    } catch { return missing(res); }
}

// Staged uploads must survive until the requested publication time. Keep
// their original TTL and recheck again when the worker actually publishes.
async function validatePages(shopId, theme, { publishAt, session = null } = {}) {
    const refs = bindings(theme);
    if (!refs.length) return;
    if (!hasChapterStorage()) throw invalid();
    const matches = await Page.countDocuments({ $and: [{ $or: refs }, available(shopId, publishAt)] }).session(session);
    if (matches === refs.length) return;
    if (publishAt) {
        throw Object.assign(new Error('A CHAPTER sample page will be unavailable at that time. Schedule an earlier publication or upload the page again.'), {
            statusCode: 400, code: 'CHAPTER_PAGE_UNAVAILABLE_AT_PUBLICATION'
        });
    }
    throw invalid();
}
async function publishPages(shopId,previous,theme,session) {
    const before = bindings(previous);
    const after = bindings(theme);
    const added = after.filter(ref => !before.some(old => old._id === ref._id));
    const removed = before.filter(ref => !after.some(now => now._id === ref._id));
    if (!added.length && !removed.length) return;
    if (!hasChapterStorage()) throw invalid();
    if (!session) throw Object.assign(new Error('Publishing fixed sample pages requires MongoDB transactions.'), {statusCode:503});
    if (added.length) {
        const result = await Page.updateMany({shop_id:shopId,withdrawnAt:null,expiresAt:{$gt:new Date()},$or:added},
            {$set:{publishedAt:new Date()},$unset:{expiresAt:1}}, {session});
        if (result.matchedCount !== added.length) throw invalid();
    }
    if (removed.length) {
        await Page.updateMany({shop_id:shopId,$or:removed},
            {$set:{withdrawnAt:new Date(),expiresAt:new Date(Date.now()+day)}},{session});
    }
}

module.exports = {upload, readPreview, readPublished, validatePages, publishPages};
