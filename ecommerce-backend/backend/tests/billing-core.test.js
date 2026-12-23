const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const Shop = require('../models/Shop');
const Subscription = require('../models/Subscription');
const VendorPlan = require('../models/VendorPlan');

const {
    DEFAULT_PLAN_DEFINITIONS,
    getPlanSlug,
    mergePlan,
    normalizePlanName,
    normalizePlanSlug
} = require('../services/billing/billingPlanService');
const { getBillingDisplayForSubscription } = require('../services/billing/billingDisplayService');
const { createTrialForShop, isBillingSuspension, TRIAL_DAYS, GRACE_DAYS } = require('../services/billing/subscriptionService');
const { getPublicPlans } = require('../controllers/publicPlanController');
const { getEffectivePlanRef } = require('../services/shops/featureAccessService');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('billing default plans match Beginner Starter Growth Pro business rules', () => {
    assert.equal(DEFAULT_PLAN_DEFINITIONS.Beginner.monthlyPrice, 499);
    assert.equal(DEFAULT_PLAN_DEFINITIONS.Beginner.slug, 'beginner');
    assert.equal(DEFAULT_PLAN_DEFINITIONS.Beginner.yearlyPrice, 4990);
    assert.equal(DEFAULT_PLAN_DEFINITIONS.Beginner.productLimit, 25);
    assert.equal(DEFAULT_PLAN_DEFINITIONS.Beginner.staffLimit, 0);
    assert.equal(DEFAULT_PLAN_DEFINITIONS.Beginner.limits.imagesPerProduct, 3);
    assert.equal(DEFAULT_PLAN_DEFINITIONS.Beginner.limits.aiProductCreationsPerWeek, 0);
    assert.equal(DEFAULT_PLAN_DEFINITIONS.Beginner.features.storeBuilder, false);
    assert.equal(DEFAULT_PLAN_DEFINITIONS.Beginner.features.aiProductCreation, false);
    assert.equal(DEFAULT_PLAN_DEFINITIONS.Beginner.features.analytics, false);

    assert.equal(DEFAULT_PLAN_DEFINITIONS.Starter.monthlyPrice, 999);
    assert.equal(DEFAULT_PLAN_DEFINITIONS.Starter.slug, 'starter');
    assert.equal(DEFAULT_PLAN_DEFINITIONS.Starter.yearlyPrice, 9990);
    assert.equal(DEFAULT_PLAN_DEFINITIONS.Starter.productLimit, 100);
    assert.equal(DEFAULT_PLAN_DEFINITIONS.Starter.staffLimit, 1);
    assert.equal(DEFAULT_PLAN_DEFINITIONS.Starter.features.customDomain, false);
    assert.equal(DEFAULT_PLAN_DEFINITIONS.Starter.features.growthCenter, false);

    assert.equal(DEFAULT_PLAN_DEFINITIONS.Growth.monthlyPrice, 1999);
    assert.equal(DEFAULT_PLAN_DEFINITIONS.Growth.productLimit, 500);
    assert.equal(DEFAULT_PLAN_DEFINITIONS.Growth.features.growthCenter, true);

    assert.equal(DEFAULT_PLAN_DEFINITIONS.Pro.monthlyPrice, 3999);
    assert.equal(DEFAULT_PLAN_DEFINITIONS.Pro.productLimit, null);
    assert.equal(DEFAULT_PLAN_DEFINITIONS.Pro.prioritySupport, true);
});

test('billing plan helper preserves stored plan overrides and safe fallbacks', () => {
    assert.equal(normalizePlanName('Growth'), 'Growth');
    assert.equal(normalizePlanName('growth'), 'Growth');
    assert.equal(normalizePlanName('Unknown'), 'Starter');
    assert.equal(normalizePlanSlug('Pro'), 'pro');
    assert.equal(getPlanSlug('Growth'), 'growth');

    const merged = mergePlan({
        name: 'Growth',
        monthlyPrice: 1999,
        features: { aiAdGenerator: false }
    }, 'Growth');

    assert.equal(merged.monthlyPrice, 1999);
    assert.equal(merged.yearlyPrice, 19990);
    assert.equal(merged.features.growthCenter, true);
    assert.equal(merged.features.aiAdGenerator, false);
});

test('billing models include required statuses and tenant indexes', () => {
    const subscription = read('models/Subscription.js');
    const invoice = read('models/Invoice.js');
    const payment = read('models/PaymentTransaction.js');

    assert.match(subscription, /shopId:[\s\S]*unique:\s*true/);
    assert.match(subscription, /trialing/);
    assert.match(subscription, /pending_approval/);
    assert.match(subscription, /grace/);
    assert.match(subscription, /suspended/);
    assert.match(subscription, /pendingPlanId/);
    assert.match(subscription, /pendingPlanName/);
    assert.match(subscription, /pendingPlanSlug/);
    assert.match(subscription, /intendedPlanName/);
    assert.match(subscription, /activePlanName/);

    assert.match(invoice, /invoiceNumber:[\s\S]*unique:\s*true/);
    assert.match(invoice, /planName/);
    assert.match(invoice, /planSlug/);
    assert.match(invoice, /submitted/);
    assert.match(invoice, /paid/);
    assert.match(invoice, /rejected/);

    assert.match(payment, /manual_bkash/);
    assert.match(payment, /manual_nagad/);
    assert.match(payment, /manual_bank/);
    assert.match(payment, /planName/);
    assert.match(payment, /planSlug/);
    assert.match(payment, /approved/);
    assert.match(payment, /invoiceId:\s*1,\s*status:\s*1/);
});

test('billing routes are protected and mounted under vendor and super admin APIs', () => {
    const app = read('app.js');
    const vendorRoutes = read('routes/billingRoutes.js');
    const superRoutes = read('routes/superAdminRoutes.js');
    const superBillingRoutes = read('routes/superAdminBillingRoutes.js');

    assert.match(app, /app\.use\('\/api\/admin\/billing',\s*billingRoutes\)/);
    assert.match(superRoutes, /router\.use\('\/billing',\s*superAdminBillingRoutes\)/);
    assert.match(vendorRoutes, /router\.use\(protect\)/);
    assert.match(vendorRoutes, /authorize\('VendorAdmin'\)/);
    assert.doesNotMatch(vendorRoutes, /VendorStaff/);
    assert.match(vendorRoutes, /router\.post\('\/invoices',\s*createVendorInvoice\)/);
    assert.match(superRoutes, /router\.use\(requirePlatformRole\)/);
    assert.match(superBillingRoutes, /\/payments\/:id\/verify[\s\S]*billing\.payments\.review[\s\S]*requireRecentAuthentication/);
    assert.match(superBillingRoutes, /\/payments\/:id\/reject[\s\S]*billing\.payments\.review[\s\S]*requireRecentAuthentication/);
    assert.match(superRoutes, /router\.get\('\/notifications'/);
    assert.match(superRoutes, /router\.patch\('\/notifications\/read-all'/);
    assert.match(superRoutes, /router\.patch\('\/notifications\/:id\/read'/);
});

test('new vendor registration creates a trial subscription in the existing transaction', () => {
    const authController = read('controllers/authController.js');

    assert.match(authController, /createTrialForShop/);
    assert.match(authController, /createTrialForShop\(newShop, \{\s*session,\s*selectedPlanSlug,/);
    assert.match(authController, /intendedPlanId:\s*selectedPlanId \|\| null/);
    const validation = read('validations/shopValidation.js');
    assert.match(validation, /selectedPlanSlug/);
    assert.match(read('services/identity/session.js'), /isBillingSuspension\(shop\)/);
    assert.match(read('services/identity/session.js'), /isVerificationSuspension\(shop\)/);
    assert.match(authController, /accessible\(item\.shop_id, item\.role\)/);
    const subscriptionService = read('services/billing/subscriptionService.js');
    assert.match(subscriptionService, /DEFAULT_TRIAL_PLAN = 'beginner'/);
    assert.match(subscriptionService, /effectiveTrialPlan = await requirePurchasablePlan\(DEFAULT_TRIAL_PLAN, session, fence\)/);
    assert.match(subscriptionService, /activePlanName:\s*effectiveTrialPlan\.name/);
    assert.match(subscriptionService, /activePlanSlug:\s*effectiveTrialPlan\.slug/);
    assert.match(subscriptionService, /'plan\.name':\s*'Trial'/);
    assert.match(subscriptionService, /'plan\.status':\s*'Trialing'/);
    assert.equal(TRIAL_DAYS, 45);
    assert.equal(GRACE_DAYS, 3);
});

test('new trials expire after 45 days, and public pricing advertises the same term', async (t) => {
    const session = { inTransaction: () => true };
    const now = new Date(2026, 0, 1, 12);
    const newTrialEnd = new Date(2026, 1, 15, 12);
    const savedTrialEnd = new Date(2026, 0, 15, 12);
    const planQuery = Promise.resolve(null);
    planQuery.session = () => planQuery;

    t.mock.method(VendorPlan, 'findOne', () => ({ lean: () => planQuery }));
    t.mock.method(VendorPlan, 'findOneAndUpdate', (filter, update, options) => {
        assert.deepEqual(filter, { slug: 'beginner', isActive: true });
        assert.equal(options.session, session);
        return { lean: async () => ({ ...DEFAULT_PLAN_DEFINITIONS.Beginner, _id: 'trial-plan', configRevision: 1, currency: 'BDT' }) };
    });
    t.mock.method(Subscription, 'findOne', () => ({ sort: () => planQuery }));
    t.mock.method(Subscription, 'create', async documents => documents);
    const updateShop = t.mock.method(Shop, 'updateOne', () => ({ session: async () => ({}) }));

    const trial = await createTrialForShop({ _id: 'new-shop', plan: {} }, { now, session });
    assert.equal(trial.activePlanSlug, 'beginner');
    assert.equal(trial.planId, 'trial-plan');
    assert.deepEqual(trial.trialStartedAt, now);
    assert.deepEqual(trial.trialEndsAt, newTrialEnd);
    assert.deepEqual(updateShop.mock.calls[0].arguments[1].$set['plan.trialEndsAt'], newTrialEnd);

    const saved = await createTrialForShop({ _id: 'legacy-shop', plan: { trialEndsAt: savedTrialEnd } }, { now, session });
    assert.deepEqual(saved.trialEndsAt, savedTrialEnd);

    let publicPricing;
    await getPublicPlans({}, {
        status(code) {
            assert.equal(code, 200);
            return this;
        },
        json(body) {
            publicPricing = body;
        }
    });
    assert.equal(publicPricing.trialDays, 45);
});

test('manual payment verification and rejection use durable audited transitions', () => {
    const service = read('services/billing/paymentVerificationService.js');
    const controller = read('controllers/billingController.js');

    assert.match(service, /billing\.payment_submitted/);
    assert.match(service, /billing\.payment_verified/);
    assert.match(service, /billing\.payment_rejected/);
    assert.match(service, /markPendingApproval/);
    assert.match(service, /planSlug: invoice.planSlug/);
    assert.match(service, /enqueueBillingNotifications/);
    assert.match(service, /runCriticalGovernanceAction/);
    assert.match(service, /currentPayment\.status = 'approved'/);
    assert.match(service, /billing\.payment_verified/);
    assert.match(service, /billing\.payment_rejected/);
    assert.match(service, /returnToTrialOrPastDueAfterRejection/);
    assert.match(service, /Rejection reason is required/);
    assert.match(service, /enqueueBillingNotifications/);
    assert.match(controller, /pendingApprovalSubscriptions/);
    assert.match(controller, /getBillingDisplayForSubscription/);
    assert.match(controller, /exports\.createVendorInvoice/);
    assert.match(controller, /Billing invoice created/);
});

test('billing display separates trial, intended, pending, and active plans', () => {
    const trial = getBillingDisplayForSubscription({
        subscription: {
            status: 'trialing',
            activePlanName: 'Beginner',
            activePlanSlug: 'beginner',
            intendedPlanName: 'Growth',
            intendedPlanSlug: 'growth'
        }
    });
    assert.equal(trial.displayPlan, 'Trial');
    assert.equal(trial.effectivePlanName, 'Beginner');
    assert.equal(trial.effectivePlanSlug, 'beginner');
    assert.equal(trial.intendedPlanName, 'Growth');

    const pending = getBillingDisplayForSubscription({
        subscription: {
            status: 'pending_approval',
            activePlanName: 'Beginner',
            activePlanSlug: 'beginner',
            pendingPlanName: 'Pro',
            pendingPlanSlug: 'pro'
        }
    });
    assert.equal(pending.displayPlan, 'Pending Pro');
    assert.equal(pending.effectivePlanName, 'Beginner');

    const active = getBillingDisplayForSubscription({
        subscription: {
            status: 'active',
            activePlanName: 'Growth',
            activePlanSlug: 'growth'
        }
    });
    assert.equal(active.displayPlan, 'Growth');
    assert.equal(active.effectivePlanName, 'Growth');
});

test('trial entitlements use the active Beginner plan, not the intended paid plan', () => {
    const effectivePlan = getEffectivePlanRef(
        { plan: { name: 'Trial', activePlanSlug: 'beginner' } },
        {
            status: 'trialing',
            activePlanName: 'Beginner',
            activePlanSlug: 'beginner',
            intendedPlanName: 'Growth',
            intendedPlanSlug: 'growth'
        }
    );

    assert.equal(effectivePlan, 'beginner');
});

test('billing suspension is recognized without matching verification suspension', () => {
    assert.equal(isBillingSuspension({ restrictions: { billing: true } }), true);
    assert.equal(isBillingSuspension({ suspensionReason: 'Billing trial expired' }), false);
    assert.equal(isBillingSuspension({ suspensionReason: 'Payment verification required' }), false);
    assert.equal(isBillingSuspension({ suspensionReason: 'Manual policy violation' }), false);
});

test('billing gates enforce product and staff limits before create actions', () => {
    const adminRoutes = read('routes/adminRoutes.js');
    const billingGate = read('middlewares/billingGate.js');

    assert.match(adminRoutes, /requireProductLimit\(\)/);
    assert.match(adminRoutes, /requireStaffLimit/);
    assert.ok(/requireProductLimit\(\((\w+)\) => Array\.isArray\(\1\.body\?\.products\) \? \1\.body\.products\.length : 1\)/.test(adminRoutes), 'Bulk create must count the submitted rows against the product limit');
    assert.match(billingGate, /PLAN_LIMIT_REACHED/);
    assert.match(billingGate, /reserveQuota/);
    assert.match(billingGate, /SUBSCRIPTION_INACTIVE/);
});
