const Shop = require('../models/Shop');
const Product = require('../models/Product');
const { buildPublicProductQuery } = require('../services/products/publicProductQueryService');
const { FEATURE, generateDesign, readDesignBrief } = require('../services/storeBuilder/designSuggestions');
const { beginAiGeneration, completeAiGeneration, failAiGeneration, getReplayResponse } = require('../services/ai/aiGenerationPolicyService');
const { sendAiOperationError } = require('../services/ai/aiHttpErrors');
const { getWeeklyAiUsage } = require('../services/billing/planUsageService');
const { buildLimitError } = require('../services/billing/planAccessService');
const { logAudit } = require('../services/auditLogService');

exports.suggestStoreDesign = async (req, res) => {
    if (req.body?.expectedShopId !== String(req.tenantId)) {
        return res.status(409).json({ success: false, code: 'SHOP_CONTEXT_CHANGED', error: 'Reopen the builder for the current store.' });
    }
    let state;
    try {
        const input = readDesignBrief(req.body);
        state = await beginAiGeneration({ req, feature: FEATURE });
        const [shop, products] = await Promise.all([
            Shop.findById(req.tenantId).select('shopName').lean(),
            Product.find(buildPublicProductQuery(req.tenantId)).select('title category -_id').sort({ createdAt: -1, _id: 1 }).limit(10).lean()
        ]);
        if (!shop) throw Object.assign(new Error('Shop not found.'), { code: 'AI_INVALID_INPUT' });
        const data = await generateDesign({ operation: state, input, shopName: shop.shopName, products });
        const payload = { success: true, data };
        const usage = await completeAiGeneration({ req, state, result: payload, meta: data.meta });
        state = null;
        await logAudit({ req, shop_id: req.tenantId, action: 'store_builder.design_ai_suggested',
            entityType: 'ShopTheme', entityId: req.tenantId, entityLabel: shop.shopName,
            metadata: { goal: input.goal, target: input.target, source: data.meta.source } }).catch(() => {});
        return res.json({ ...payload, usage });
    } catch (error) {
        const replay = getReplayResponse(error);
        if (replay) return res.json({ ...replay, replayed: true });
        await failAiGeneration({ req, state, error });
        if (sendAiOperationError(res, error)) return;
        if (error.code === 'AI_REQUEST_IN_PROGRESS') {
            return res.status(409).json({ success: false, code: error.code, error: 'Still processing. Retry this request shortly.' });
        }
        if (error.code === 'PLAN_LIMIT_REACHED') {
            const limit = req.planAccess.limits.aiProductCreationsPerWeek;
            const usage = error.usage || await getWeeklyAiUsage({ shopId: req.tenantId, limit });
            return res.status(403).json(await buildLimitError(req.planAccess, 'aiProductCreationsPerWeek', usage, limit));
        }
        return res.status(502).json({ success: false, code: 'AI_DESIGN_UNAVAILABLE',
            error: 'No usable design was returned. Try a new request or use the built-in template.' });
    }
};
