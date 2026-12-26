'use strict';

const { createHash } = require('node:crypto');
const Joi = require('joi');
const { getSectionDisplayTitles, resolveHeroSlideFields } = require('@scaleup/storefront-theme');
const mongoose = require('mongoose');
const AnalyticsEvent = require('../../models/AnalyticsEvent');
const Shop = require('../../models/Shop');
const { getShopPlanAccess } = require('../billing/planAccessService');
const { reportInterval } = require('../orders/reportingMetrics');
const { applyEffectiveStoreTheme } = require('./effectiveThemeService');

const origin = 'sections-v1';
const sectionObservation = Joi.object({
    subdomain: Joi.string().trim().lowercase().max(253).pattern(/^[a-z0-9.-]+$/).required(),
    eventType: Joi.string().valid('section_activity').required(),
    revision: Joi.number().integer().strict().min(0).required(),
    pageId: Joi.string().pattern(/^[a-zA-Z0-9_-]{1,100}$/),
    observations: Joi.array().items(Joi.object({
        key: Joi.string().max(90).required(),
        token: Joi.string().pattern(/^[a-f0-9]{32}$/).required(),
        clicked: Joi.boolean().strict().required()
    }).unknown(false)).min(1).max(32).unique('key').unique('token').required()
}).unknown(false).required();

// Use a per-section random impression as the idempotency key. No stable
// visitor identifier, requested URL, text from the browser or device data.
const identity = (kind, shopId, value) => new mongoose.Types.ObjectId(createHash('sha256')
    .update(JSON.stringify([kind, String(shopId), String(value)])).digest('hex').slice(0, 24));

function visibleTargets(theme, pageId) {
    const page = pageId && theme.customPages?.find(item => item.id === pageId);
    const result = new Map();
    if (pageId && !page) return result;
    const add = (key, title) => result.set(key, {
        key, title: String(title).slice(0, 120),
        page: page ? 'page:' + page.id : 'home',
        pageTitle: page ? page.title : 'Homepage'
    });
    if (!page) {
        const hero = theme.hero || {};
        if (!hero.hidden) {
            const slides = hero.bannerSlides?.length ? hero.bannerSlides : [{}];
            slides.forEach((source, i) => {
                const slide = resolveHeroSlideFields(source, i, hero);
                if (slide.enabled !== false) add('hero:' + slide.id, 'Banner ' + (i + 1) + (slide.title ? ' · ' + slide.title : ''));
            });
        }
        if (theme.allProducts?.isEnabled !== false) add('catalog', theme.allProducts?.title || 'All products');
    }
    const sections = (page ? page.sections : theme.homepageSections) || [];
    const titles = getSectionDisplayTitles(sections);
    for (const [index, section] of sections.entries()) {
        if (!section.id || section.isEnabled === false) continue;
        if (section.mobileSettings?.isVisible === false && section.desktopSettings?.isVisible === false) continue;
        add('section:' + section.id, titles[index]);
    }
    return result;
}

async function observeSections(shop_id, { pageId, observations, revision }) {
    const [shop, access] = await Promise.all([
        Shop.findById(shop_id).select('shopName subdomain theme themeRevision branding plan').lean(),
        getShopPlanAccess(shop_id)
    ]);
    if (!shop || !access.features?.analytics || Number(shop.themeRevision || 0) !== revision) return false;
    await applyEffectiveStoreTheme(shop, access, { includePageContent: Boolean(pageId) });
    const targets = visibleTargets(shop.theme, pageId);
    if (!observations.every(entry => targets.has(entry.key))) return false;
    const now = new Date();
    const operations = observations.map(({ key, token, clicked }) => {
        const _id = identity('view', shop_id, token);
        const target = targets.get(key);
        // A click can arrive ahead of the impression batch. Never erase a
        // recorded click if that delayed observation or a retry arrives later.
        return { updateOne: {
            filter: { _id, shop_id, origin, eventType: 'section_activity', 'metadata.key': key, 'metadata.page': target.page },
            update: {
                $setOnInsert: {
                    sessionId: String(_id), createdAt: now, 'metadata.title': target.title,
                    'metadata.pageTitle': target.pageTitle, 'metadata.revision': revision,
                    expiresAt: new Date(+now + 86400000 * AnalyticsEvent.RAW_RETENTION_DAYS)
                },
                ...(clicked ? { $max: { 'metadata.clickedAt': now } } : {})
            },
            upsert: true, setDefaultsOnInsert: false
        } };
    });
    try {
        await AnalyticsEvent.bulkWrite(operations, { ordered: false, timestamps: false });
    } catch (error) {
        if (error.code !== 11000) throw error;
        return false; // Duplicate token used against a different section.
    }
    return true;
}

async function recordSectionOrder(shop_id, orderId, token, now = new Date()) {
    if (!shop_id || !orderId || typeof token !== 'string' || !/^[a-f0-9]{32}$/.test(token)) return false;
    const activity = await AnalyticsEvent.findOne({
        _id: identity('view', shop_id, token), shop_id, origin, eventType: 'section_activity',
        'metadata.clickedAt': { $gt: new Date(+now - 30 * 60000), $lte: now }
    }).select('sessionId metadata').maxTimeMS(1500).lean();
    if (!activity) return false;
    const _id = identity('order', shop_id, orderId);
    const result = await AnalyticsEvent.updateOne({ _id, shop_id, origin, eventType: 'section_order' }, {
        $setOnInsert: { order_id: orderId, sessionId: activity.sessionId, metadata: activity.metadata, createdAt: now }
    }, { upsert: true, timestamps: false, maxTimeMS: 1500 });
    return Boolean(result.upsertedCount);
}

async function getSectionAnalytics(shopId, range) {
    const { from, to, timezone } = reportInterval({ range });
    const activity = { $eq: ['$eventType', 'section_activity'] };
    const rows = await AnalyticsEvent.aggregate([
        { $match: { shop_id: new mongoose.Types.ObjectId(String(shopId)), origin,
            eventType: { $in: ['section_activity', 'section_order'] }, createdAt: { $gte: from, $lt: to } } },
        { $sort: { createdAt: -1 } },
        { $group: {
            _id: { key: '$metadata.key', page: '$metadata.page' },
            title: { $first: '$metadata.title' }, pageTitle: { $first: '$metadata.pageTitle' },
            views: { $sum: { $cond: [activity, 1, 0] } },
            clicks: { $sum: { $cond: [{ $and: [activity, { $ne: [{ $ifNull: ['$metadata.clickedAt', null] }, null] }] }, 1, 0] } },
            orders: { $sum: { $cond: [activity, 0, 1] } }
        } },
        { $sort: { views: -1, clicks: -1, orders: -1, '_id.key': 1 } },
        { $limit: 501 },
        { $project: { _id: 0, key: '$_id.key', page: '$_id.page', title: 1, pageTitle: 1, views: 1, clicks: 1, orders: 1 } }
    ]).option({ maxTimeMS: 5000 });
    // Older events have only the generic section title. They can also be
    // combined with another revision whose position numbers have changed.
    const labels = new Map();
    for (const row of rows) {
        const label = row.page + '/' + row.title;
        if (!labels.has(label)) labels.set(label, []);
        labels.get(label).push(row);
    }
    for (const matches of labels.values()) {
        if (matches.length < 2) continue;
        for (const row of matches) row.title += ' · ' + row.key.replace(/^section:/, '');
    }
    return { from, to, timezone, rows: rows.slice(0, 500), limited: rows.length > 500 };
}

module.exports = { sectionObservation, observeSections, recordSectionOrder, getSectionAnalytics, visibleTargets };
