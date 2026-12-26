const { z } = require('zod');
const { parseTaka } = require('../services/finance/money');
const { validRate } = require('../services/promotionRules');

const ids = z.array(z.string().regex(/^[a-f\d]{24}$/i).toLowerCase());
const amount = z.number().nonnegative().max(Number.MAX_SAFE_INTEGER);
const bdt = amount.refine(n => { try { parseTaka(n); return true; } catch { return false; } });
const date = z.union([z.iso.datetime({ offset: true }), z.iso.date()]).nullable();

// A scope change replaces the old selection, including IDs from the previous scope.
const appliesTo = z.strictObject({
    scope: z.enum(['ALL', 'PRODUCTS', 'COLLECTIONS', 'CATEGORIES']),
    productIds: ids.default([]),
    collectionIds: ids.default([]),
    categories: z.array(z.string().trim().min(1).max(80)).default([])
}).refine(selection =>
    (selection.productIds.length > 0) === (selection.scope === 'PRODUCTS') &&
    (selection.collectionIds.length > 0) === (selection.scope === 'COLLECTIONS') &&
    (selection.categories.length > 0) === (selection.scope === 'CATEGORIES')
);

const buyXGetY = z.strictObject({
    buyQuantity: z.int().nonnegative().optional(),
    getQuantity: z.int().nonnegative().optional(),
    getDiscountPercent: z.number().refine(validRate).optional()
}).refine(value => Object.keys(value).length > 0);

// Neither schema accepts document metadata, ownership, plan state or usage counters.
const createPromotionSchema = z.strictObject({
    name: z.string().trim().min(1).max(120),
    code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{2,40}$/),
    type: z.enum(['PERCENTAGE', 'FIXED_AMOUNT', 'BUY_X_GET_Y', 'FREE_SHIPPING', 'FIRST_ORDER']),
    value: amount.optional(),
    appliesTo: appliesTo.optional(),
    buyXGetY: buyXGetY.optional(),
    minSubtotal: bdt.optional(),
    startsAt: date.optional(),
    expiresAt: date.optional(),
    usageLimit: z.int().positive().nullable().optional(),
    perCustomerLimit: z.int().positive().optional(),
    isActive: z.boolean().optional()
});

const updatePromotionSchema = createPromotionSchema.partial().extend({
    expectedUpdatedAt: z.iso.datetime().optional()
}).refine(value => Object.keys(value).some(key => key !== 'expectedUpdatedAt'));

module.exports = { createPromotionSchema, updatePromotionSchema };
