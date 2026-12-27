const mongoose = require('mongoose');
const { retainedProductMedia } = require('./productMediaRetention');
const Photo = require('../../models/ProductDraftPhoto');
const { cloudinary, uploadDraftProductImage } = require('../../config/cloudinary');

const scope = req => ({ shop_id: req.tenantId, actor: req.user._id });
const ready = () => ({ state: 'ready', expiresAt: { $gt: new Date() } });
const describe = photo => ({ id: String(photo._id), photoKey: photo.photoKey, expiresAt: photo.expiresAt });

function checkPhotoScope(req, res, next) {
    const { draftId, photoKey } = req.params;
    if (!/^[a-f\d-]{36}$/i.test(draftId) || (photoKey && !/^[a-f\d]{64}$/i.test(photoKey))) {
        return res.status(400).json({ error: 'Invalid product draft or photo identifier.' });
    }
    if (req.get('X-Product-Shop') !== String(req.tenantId) || req.get('X-Product-Actor') !== String(req.user._id)) {
        return res.status(403).json({ error: 'Return to the original shop and account to upload these photos.' });
    }
    next();
}

async function listDraftPhotos(req, res) {
    const photos = await Photo.find({ ...scope(req), draftId: req.params.draftId, ...ready() }).select('photoKey expiresAt').lean();
    res.set('Cache-Control', 'no-store').json({ data: photos.map(describe) });
}

async function replayDraftPhoto(req, res, next) {
    const existing = await Photo.findOne({
        ...scope(req), draftId: req.params.draftId, photoKey: req.params.photoKey, ...ready()
    }).lean();
    if (existing) return res.json({ data: describe(existing) });
    next();
}

async function stageDraftPhoto(req, res) {
    if (!req.file) return res.status(400).json({ error: 'Choose a product photo to upload.' });
    const photo = new Photo({
        ...scope(req), draftId: req.params.draftId, photoKey: req.params.photoKey,
        expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000)
    });
    const folder = `shop_products/drafts/${photo.shop_id}`;
    photo.publicId = `${folder}/${photo._id}`;
    try {
        const result = await uploadDraftProductImage(req.file, { folder, public_id: String(photo._id) }, () => photo.save());
        photo.publicId = result.public_id || photo.publicId;
        if (!require('../assets/publicMedia').classifyPublicMedia(result.secure_url)) {
            throw new Error('The photo provider did not confirm a public image URL.');
        }
        photo.url = result.secure_url;
        photo.state = 'ready';
        await photo.save();
        res.status(201).json({ data: describe(photo) });
    } catch (error) {
        if (error.statusCode === 400) return res.status(400).json({ error: error.message });
        console.error('Cannot stage product photo:', error.message);
        res.status(503).json({ error: 'The photo could not be uploaded. Try this photo again.' });
    }
}

async function takeDraftPhotos(req, ids, session) {
    if (!Array.isArray(ids) || !ids.length || ids.length > 15 || new Set(ids).size !== ids.length ||
        ids.some(id => typeof id !== 'string' || !mongoose.isObjectIdOrHexString(id))) {
        throw Object.assign(new Error('Choose valid photos for this product.'), { statusCode: 400 });
    }
    const query = { ...scope(req), _id: { $in: ids }, ...ready() };
    const photos = await Photo.find(query).session(session).lean();
    if (photos.length !== ids.length) {
        throw Object.assign(new Error('Some product photos are unavailable or expired. Review and retry the save.'), {
            statusCode: 409, code: 'DRAFT_PHOTO_UNAVAILABLE'
        });
    }
    const deleted = await Photo.deleteMany(query, { session });
    if (deleted.deletedCount !== ids.length) {
        throw Object.assign(new Error('Some product photos changed. Review and retry the save.'), {
            statusCode: 409, code: 'DRAFT_PHOTO_UNAVAILABLE'
        });
    }
    const urls = new Map(photos.map(photo => [String(photo._id), photo.url]));
    return ids.map(id => urls.get(id.toLowerCase()));
}

async function cleanupDraftPhotos(limit = 50) {
    const expired = { expiresAt: { $lte: new Date() } };
    const photos = await Photo.find(expired).sort('expiresAt').limit(limit).select('_id').lean();
    for (const { _id } of photos) {
        // Claim before contacting Cloudinary so a save can never attach a photo being deleted.
        const photo = await Photo.findOneAndUpdate({ _id, ...expired }, { state: 'cleaning' }, { returnDocument: 'after' });
        if (!photo) continue;
        try {
            if (await retainedProductMedia(photo.publicId, photo.url)) continue;
            const result = await cloudinary.uploader.destroy(photo.publicId, { resource_type: 'image' });
            if (['ok', 'not found'].includes(result?.result)) await Photo.deleteOne({ _id, shop_id: photo.shop_id, actor: photo.actor, state: 'cleaning' });
        } catch { /* Leave the photo for the next cleanup pass. */ }
    }
}

module.exports = { checkPhotoScope, listDraftPhotos, replayDraftPhoto, stageDraftPhoto, takeDraftPhotos, cleanupDraftPhotos };
