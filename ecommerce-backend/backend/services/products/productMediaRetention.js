'use strict';
const Product = require('../../models/Product');
const ProductSubmission = require('../../models/ProductSubmission');

// Provider IDs are global within the account. A reference anywhere vetoes
// cleanup, including a historical reference in a different tenant.
async function retainedProductMedia(publicId, url) {
    if (typeof publicId !== 'string' || !publicId || publicId.length > 255) return true;
    if (await ProductSubmission.exists({ assets: { $elemMatch: { publicId, keep: true } } })) return true;
    const escaped = publicId.replace(/[.*+?^{}$()|[\]\\]/g, '\\$&');
    const suffix = new RegExp('/' + escaped + '(?:\\.[a-zA-Z0-9]+)?(?:[?#].*)?$');
    const sources = url ? [url, suffix] : [suffix];
    if (await require('../../models/Category').exists({ $or: [
        { 'coverImage.publicId': publicId }, { 'coverImage.url': { $in: sources } }
    ] })) return true;
    if (await require('../../models/StoreBuilderAsset').exists({ publicId, status: { $ne: 'deleted' } })) return true;
    return Boolean(await Product.exists({ $or: [
        { images: { $in: sources } }, { videos: { $in: sources } },
        { coverMediaId: { $in: sources } }, { 'variants.image': { $in: sources } }
    ] }));
}
module.exports = { retainedProductMedia };
