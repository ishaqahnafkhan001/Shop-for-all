'use strict';

const mongoose = require('mongoose');
const store = () => require('./privateAssets');

// No provider write happens while parsing multipart input. Controllers validate
// the resource and actor before calling this function. On retries the database
// callback reuses the same durable staging identifiers.
async function saveWithEvidence({ req, shopId, resourceId, purpose, files, ownerId }, save) {
    const assetIds = [];
    try {
        for (const file of files) {
            assetIds.push(await store().stage({ req, shopId, resourceId, purpose, file, ownerId }));
        }
        return await mongoose.connection.transaction(async session => {
            const saved = await save(session, files.map((file, index) => ({
                assetId: assetIds[index], mimeType: file.mimetype, sizeBytes: file.buffer.length
            })));
            if (assetIds.length) {
                await store().commit({ assetIds, shopId, resourceId, purpose, session });
            }
            return saved;
        });
    } catch (error) {
        if (assetIds.length) await store().abandon(assetIds);
        throw error;
    }
}

async function linksFor(req, { shopId, resourceId, purpose }, attachments) {
    const links = [];
    for (const item of attachments || []) {
        if (!item.assetId) continue;
        try {
            const { url, expiresAt } = await store().issue({
                req, shopId, resourceId, purpose, assetId: item.assetId
            });
            links.push({ url, expiresAt, mimeType: item.mimeType, sizeBytes: item.sizeBytes || item.size });
        } catch {
            // An unavailable, expired or unauthorized asset has no URL fallback.
        }
    }
    return links;
}

module.exports = { saveWithEvidence, linksFor };
