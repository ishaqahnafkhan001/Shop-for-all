'use strict';

const assert = require('node:assert/strict');
const os = require('node:os');
const { Types } = require('mongoose');
const {
    Shop, Order, Product, Promotion, User
} = require('../helpers/launchSafetyHarness');
const Subscription = require('../../models/Subscription');
const Guard = require('../../models/PlanCheckoutFence');
const Job = require('../../models/Job');
const { createSnapshot } = require('../../services/finance/accepted');
const { round, mib } = require('./capacity-metrics.cjs');

const id = () => new Types.ObjectId();
const tiers = ['pro', 'beginner', 'starter', 'growth', 'beginner', 'starter', 'beginner', 'starter', 'growth', 'beginner'];
const sizes = { beginner: [12, 4, 8], starter: [32, 8, 16], growth: [58, 12, 24], pro: [96, 16, 36] };
const reserved = 3;
const initial = 1003;
const variantId = productId => new Types.ObjectId('aabbcc' + String(productId).slice(6));
const productId = (shop, line) => new Types.ObjectId('bb' + String(shop._id).slice(4) +
    line.toString(16).padStart(2, '0'));
const price = line => 400 + line * 10;
const product = (shop, line) => {
    const _id = productId(shop, line);
    return { product: { _id }, variant: { _id: variantId(_id) } };
};

function occupancy(shops, traffic = () => 1) {
    const map = new Map();
    for (const shop of shops) {
        const slot = Guard.slotFor(shop._id);
        const slots = map.get(shop.tier) || Array(64).fill(0);
        slots[slot] += traffic(shop);
        map.set(shop.tier, slots);
    }
    return Object.fromEntries([...map].map(([tier, counts]) => {
        const total = counts.reduce((a,b) => a+b, 0);
        const matchingPairs = counts.reduce((n,k) => n + k*(k-1)/2, 0);
        return [tier, { total, occupied: counts.filter(Boolean).length, max: Math.max(...counts),
            matchingPairs, matchingPairPct: total > 1 ? round(200 * matchingPairs / total / (total-1)) : 0, counts }];
    }));
}

// Deliberately correlated counter bits are a sensitivity test, never observed
// customer history. Use the real slot function, including for synthetic ids.
function clustered(shops) {
    return shops.map(({ tier }, i) => ({
        tier, _id: new Types.ObjectId((BigInt('0x66000000daaa112233000000') + 16n * BigInt(i)).toString(16))
    }));
}

async function seed(ctx, db, shops, count) {
    const { plans, shops: { shopA }, products: { productA }, orders: { orderA } } = ctx.data;
    const subscription = await Subscription.findOne({ shopId: shopA._id }).lean();
    const baseShop = shopA.toObject();
    const base = productA.product.toObject();
    const order = orderA.toObject();
    const coupon = await Promotion.findOne({ shop_id: shopA._id }).lean();
    // Keep batches small. Never retain large ODM graphs or entire catalogs.
    while (shops.length + 2 < count) {
        assert.ok(mib(os.freemem()) >= 768, 'Stop before seeding with insufficient host headroom.');
        const records = new Map([Shop, Subscription, Product, Promotion, User, Order, Job].map(m => [m, []]));
        const target = Math.min(count - 2, shops.length + 20);
        for (let i = shops.length; i < target; i++) {
            const tier = tiers[i % tiers.length], plan = plans[tier], _id = id(), subdomain = 'cap' + (i + 1000);
            const [minimum, customers, histories] = sizes[tier];
            const lines = minimum + i % 7;
            const shop = { _id, subdomain, tier, lines };
            shops.push(shop);
            const scope = { shop_id: _id };
            records.get(Shop).push({ ...baseShop, _id, shopName: subdomain, subdomain, searchNameNormalized: subdomain,
                plan: { ...baseShop.plan, name: plan.name, activePlanSlug: tier, status: 'Active' } });
            records.get(Subscription).push({ ...subscription, _id: id(), shopId: _id, planId: plan._id,
                activePlanName: plan.name, activePlanSlug: tier });
            for (let line = 0; line < lines; line++) {
                const key = 'item-' + line, unit = price(line), item = product(shop, line);
                records.get(Product).push({ ...base, ...scope, _id: item.product._id,
                    slug: key, title: 'Item ' + line, pricing: { ...base.pricing, sellingPrice: unit, buyingPrice: 200 },
                    variants: [{ ...base.variants[0], _id: item.variant._id, sku: key, stock: initial,
                        pricing: { ...base.variants[0].pricing, price: unit, costPrice: 200 },
                        inventory: { ...base.variants[0].inventory, reservedStock: reserved, stock: initial } }] });
            }
            if (tier !== 'beginner') records.get(Promotion).push({
                ...coupon, ...scope, _id: id(), code: 'LOCAL', usageCount: 0, usageLimit: 1000
            });
            const buyers = Array.from({ length: customers }, () => id());
            for (const buyer of buyers) records.get(User).push({
                ...scope, _id: buyer, role: 'Customer', status: 'Active', fullName: 'Earlier guest',
                email: buyer + '@checkout.invalid', checkoutGuest: true, phone: '01700000000'
            });
            for (let n = 0; n < histories; n++) {
                const line = n % lines, item = product(shop, line), unit = price(line);
                const createdAt = new Date(Date.now() - (n + 1) * 86400000);
                const record = { ...order, _id: id(), ...scope, customer: buyers[n % buyers.length], createdAt, updatedAt: createdAt,
                    items: [{ ...order.items[0], _id: id(), productId: item.product._id, variantId: item.variant._id,
                        title: 'Item ' + line, sku: 'item-' + line, price: unit, buyingPrice: 200, total: unit }],
                    pricing: { ...order.pricing, subtotal: unit, total: unit + 80 },
                    payment: { ...order.payment, codLiabilityPaisa: (unit + 80) * 100 } };
                record.acceptedPricing = createSnapshot(record);
                records.get(Order).push(record);
            }
            records.get(Job).push({ ...scope, _id: id(), name: 'order.placed_receipt', queue: 'email',
                payload: { orderId: records.get(Order).at(-1)._id }, status: 'queued',
                runAt: new Date(Date.now() - 60000), attempts: 0, maxAttempts: 5, createdAt: new Date() });
        }
        for (const [model, rows] of records) if (rows.length) await model.collection.insertMany(rows);
    }
    const documents = {};
    for (const model of [Shop, Subscription, Product, Promotion, User, Order, Job]) {
        documents[model.modelName] = await model.countDocuments();
    }
    assert.equal(documents.Shop, count);
    assert.equal(documents.Subscription, count);
    const stat = await db.command({ dbStats: 1 });
    const example = shops[0], item = product(example, 0);
    const queries = {
        product: [Product, { shop_id: example._id, _id: { $in: [item.product._id] } }],
        history: [Order, { shop_id: example._id, 'checkoutIdentity.guestContactDigest': 'absent', 'promotion.code': 'LOCAL' }],
        subscription: [Subscription, { shopId: example._id }],
        guard: [Guard, { planId: plans.pro._id, slot: Guard.slotFor(example._id) }]
    };
    const plansObserved = {};
    for (const [name, [model, query]] of Object.entries(queries)) {
        const { executionStats, queryPlanner } = await model.collection.find(query).limit(10).explain('executionStats');
        const indexes = Array.from(new Set([...JSON.stringify(queryPlanner.winningPlan)
            .matchAll(/"indexName":"([^"]+)"/g)].map(m => m[1])));
        const { nReturned, totalDocsExamined, totalKeysExamined } = executionStats;
        plansObserved[name] = { indexes, nReturned, totalDocsExamined, totalKeysExamined };
    }
    return {
        documents, dataMiB: mib(stat.dataSize), indexesMiB: mib(stat.indexSize), plansObserved,
        generated: occupancy(shops), clustered: occupancy(clustered(shops))
    };
}

module.exports = { seed, product, price, reserved, initial, occupancy };
