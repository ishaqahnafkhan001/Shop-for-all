const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { once } = require('node:events');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { connectTestDatabase, clearCollections, closeTestDatabase } = require('./ownedMongo.cjs');

const Account = require('../../models/Account');
const AnalyticsEvent = require('../../models/AnalyticsEvent');
const ConsentLog = require('../../models/ConsentLog');
const InventoryLog = require('../../models/InventoryLog');
const Order = require('../../models/Order');
const Product = require('../../models/Product');
const Promotion = require('../../models/Promotion');
const Shop = require('../../models/Shop');
const ShopMembership = require('../../models/ShopMembership');
const StaffPermission = require('../../models/StaffPermission');
const Subscription = require('../../models/Subscription');
const User = require('../../models/User');
const VendorPlan = require('../../models/VendorPlan');
const VendorVerification = require('../../models/VendorVerification');
const { PLAN_DEFINITIONS } = require('../../config/subscriptionPlans');
const { buildCheckoutItemsHash, verifyCheckoutPhoneOtp } = require('../../services/checkout/checkoutOtpService');
const { createOtp, PURPOSES } = require('../../services/otpService');
const { normalizeBDPhone } = require('../../utils/phoneUtils');

const DEFAULT_PASSWORD = 'LaunchPass@123';

const buildStoredPlan = (plan) => ({
    ...plan,
    productLimit: plan.limits.productCount,
    staffLimit: plan.limits.staffAccounts
});

const seedPlans = async () => {
    const plans = await VendorPlan.create(
        Object.values(PLAN_DEFINITIONS).map(buildStoredPlan)
    );
    return Object.fromEntries(plans.map(plan => [plan.slug, plan]));
};

const setShopPlan = async ({ shopId, plan, status = 'active' }) => {
    await Subscription.findOneAndUpdate(
        { shopId },
        {
            $set: {
                planId: plan._id,
                activePlanName: plan.name,
                activePlanSlug: plan.slug,
                status,
                billingCycle: 'monthly',
                currentPeriodStart: new Date(),
                currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
            }
        },
        { upsert: true, returnDocument: 'after' }
    );

    await Shop.updateOne(
        { _id: shopId },
        { $set: { 'plan.name': plan.name, 'plan.status': status === 'active' ? 'Active' : 'Trialing' } }
    );
};

const clearDatabase = async () => {
    await clearCollections();
    require('../../services/cacheService').resetMemoryCacheForTests();
    require('../../middlewares/tenant').resetTenantCacheForTests();
};

const startTestServer = async () => {
    const app = require('../../app');
    // Fixture DDL completes before HTTP transactions. Surface every model error.
    await Promise.all(Object.values(require('mongoose').models).map(model => model.init()));
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const { port } = server.address();

    return {
        baseUrl: `http://127.0.0.1:${port}`,
        close: () => new Promise(resolve => server.close(resolve))
    };
};

const parseSetCookie = (headers) => {
    const values = [];
    if (typeof headers.getSetCookie === 'function') {
        values.push(...headers.getSetCookie());
    } else {
        const value = headers.get('set-cookie');
        if (value) values.push(value);
    }

    return values.reduce((acc, value) => {
        const [pair] = String(value).split(';');
        const index = pair.indexOf('=');
        if (index > 0) acc[pair.slice(0, index)] = pair.slice(index + 1);
        return acc;
    }, {});
};

const makeCookieHeader = (jar = {}) => Object.entries(jar)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([key, value]) => `${key}=${value}`)
    .join('; ');

const createClient = (baseUrl, initialCookies = {}) => {
    const jar = { ...initialCookies };

    const request = async (method, path, options = {}) => {
        const headers = {
            ...(options.body !== undefined && !(options.body instanceof FormData)
                ? { 'content-type': 'application/json' }
                : {}),
            ...(makeCookieHeader(jar) ? { cookie: makeCookieHeader(jar) } : {}),
            ...(options.headers || {})
        };

        const response = await fetch(`${baseUrl}${path}`, {
            method,
            headers,
            body: options.body === undefined || options.body instanceof FormData
                ? options.body
                : JSON.stringify(options.body)
        });

        Object.assign(jar, parseSetCookie(response.headers));

        const text = await response.text();
        let body = null;
        try {
            body = text ? JSON.parse(text) : null;
        } catch {
            body = text;
        }

        return {
            status: response.status,
            headers: response.headers,
            setCookieHeader: response.headers.get('set-cookie') || '',
            body,
            text,
            cookies: { ...jar }
        };
    };

    const getCsrfToken = async () => {
        const response = await request('GET', '/api/auth/csrf-token');
        assert.equal(response.status, 200);
        return response.body.csrfToken;
    };

    const unsafe = async (method, path, body, options = {}) => {
        const csrfToken = options.csrfToken || await getCsrfToken();
        return request(method, path, {
            ...options,
            body,
            headers: {
                'x-csrf-token': csrfToken,
                ...(options.headers || {})
            }
        });
    };

    return {
        jar,
        request,
        get: (path, options) => request('GET', path, options),
        post: (path, body, options) => request('POST', path, { ...options, body }),
        put: (path, body, options) => request('PUT', path, { ...options, body }),
        patch: (path, body, options) => request('PATCH', path, { ...options, body }),
        delete: (path, options) => request('DELETE', path, options),
        unsafePost: (path, body, options) => unsafe('POST', path, body, options),
        unsafePut: (path, body, options) => unsafe('PUT', path, body, options),
        unsafePatch: (path, body, options) => unsafe('PATCH', path, body, options),
        unsafeDelete: (path, body, options) => unsafe('DELETE', path, undefined, options)
    };
};

const createIdentity = async ({
    shop,
    email,
    role,
    fullName,
    permissions = {},
    platformRole = 'None'
}) => {
    const passwordHash = await bcrypt.hash(DEFAULT_PASSWORD, 10);
    const account = await Account.create({
        email,
        passwordHash,
        fullName,
        phone: '01700000000',
        platformRole
    });

    const userPayload = {
        fullName,
        email,
        password: passwordHash,
        role,
        status: 'Active',
        permissions,
        account_id: account._id,
        phone: '01700000000'
    };

    if (shop) userPayload.shop_id = shop._id;

    const user = await User.create(userPayload);
    let membership = null;
    let grant = null;

    if (shop) {
        membership = await ShopMembership.create({
            account_id: account._id,
            shop_id: shop._id,
            role,
            legacyUser_id: user._id
        });

        user.membership_id = membership._id;
        await user.save();

        if (role === 'VendorStaff') {
            grant = await StaffPermission.create({
                account_id: account._id,
                membership_id: membership._id,
                shop_id: shop._id,
                legacyUser_id: user._id,
                permissions
            });
        }
    }

    return { account, user, membership, grant, email, password: DEFAULT_PASSWORD };
};

const createTokenCookie = identity => ({
    token: identity.account._id ? require('../../services/identity/session').sign({ ...identity, authTime: 0 })
        : jwt.sign({ id: identity.user._id, role: identity.user.role }, process.env.JWT_SECRET, { expiresIn: '7d' })
});

const createProduct = async ({
    shop,
    title,
    slug,
    sellingPrice = 1000,
    buyingPrice = 400,
    stock = 20,
    category = 'Launch Safety'
}) => {
    const product = await Product.create({
        shop_id: shop._id,
        title,
        slug,
        description: `${title} description`,
        shortDescription: `${title} short description`,
        category,
        tags: ['launch-safety'],
        images: ['https://res.cloudinary.com/demo/image/upload/v1710000001/products/test.jpg'],
        pricing: {
            sellingPrice,
            buyingPrice,
            discount: 0
        },
        variants: [{
            sku: `${slug}-sku`,
            attributes: [{ name: 'Size', value: 'Default' }],
            stock,
            pricing: {
                price: sellingPrice,
                compareAtPrice: sellingPrice + 200,
                costPrice: buyingPrice
            },
            inventory: {
                stock,
                lowStockThreshold: 2,
                trackQuantity: true,
                allowOversell: false
            },
            status: 'active',
            isActive: true
        }],
        status: 'Published',
        isActive: true,
        isDeleted: false,
        averageRating: 4.8,
        numReviews: 6
    });

    return {
        product,
        variant: product.variants[0]
    };
};

const createOrder = async ({ shop, customer, product, variant, status = 'Pending' }) => {
    return Order.create({
        shop_id: shop._id,
        customer: customer._id,
        items: [{
            productId: product._id,
            variantId: variant._id,
            title: product.title,
            sku: variant.sku,
            attributes: variant.attributes,
            quantity: 1,
            price: product.pricing.sellingPrice,
            buyingPrice: product.pricing.buyingPrice,
            total: product.pricing.sellingPrice
        }],
        pricing: {
            subtotal: product.pricing.sellingPrice,
            discount: 0,
            shipping: 80,
            tax: 0,
            total: product.pricing.sellingPrice + 80
        },
        payment: {
            method: 'COD',
            status: 'Pending'
        },
        shipping: {
            zone: 'Inside Dhaka',
            cost: 80,
            address: {
                fullName: customer.fullName,
                phone: customer.phone || '01700000000',
                addressLine: '123 Launch Safety Road',
                city: 'Dhaka'
            }
        },
        status,
        source: 'test'
    });
};

const seedLaunchSafetyData = async () => {
    const plans = await seedPlans();
    const shopA = await Shop.create({
        shopName: 'Launch Shop A',
        subdomain: 'launchshopa',
        isActive: true,
        approvalStatus: 'Approved',
        featureFlags: { customDomain: true },
        verification: {
            status: 'approved',
            approvedAt: new Date()
        },
        theme: {
            navigation: [{ label: 'Home', url: '/' }],
            hero: { title: 'Shop A Hero', ctaUrl: '/products' },
            policies: { privacy: 'Shop A privacy policy' },
            homepageSections: []
        }
    });

    const shopB = await Shop.create({
        shopName: 'Launch Shop B',
        subdomain: 'launchshopb',
        isActive: true,
        approvalStatus: 'Approved',
        featureFlags: { customDomain: true },
        verification: {
            status: 'approved',
            approvedAt: new Date()
        },
        theme: {
            navigation: [{ label: 'Home', url: '/' }],
            hero: { title: 'Shop B Hero', ctaUrl: '/products' },
            policies: { privacy: 'Shop B privacy policy' },
            homepageSections: []
        }
    });

    const vendorA = await createIdentity({
        shop: shopA,
        email: 'vendor-a@launch.example.com',
        role: 'VendorAdmin',
        fullName: 'Vendor Admin A',
        permissions: {
            products: true,
            orders: true,
            customers: true,
            promotions: true,
            analytics: true,
            storeBuilder: true,
            settings: true,
            staff: true
        }
    });

    const vendorB = await createIdentity({
        shop: shopB,
        email: 'vendor-b@launch.example.com',
        role: 'VendorAdmin',
        fullName: 'Vendor Admin B',
        permissions: {
            products: true,
            orders: true,
            customers: true,
            promotions: true,
            analytics: true,
            storeBuilder: true,
            settings: true,
            staff: true
        }
    });

    const staffA = await createIdentity({
        shop: shopA,
        email: 'staff-a@launch.example.com',
        role: 'VendorStaff',
        fullName: 'Staff A',
        permissions: {
            products: true,
            orders: true,
            customers: false,
            promotions: false,
            analytics: false,
            storeBuilder: false,
            settings: false,
            staff: false
        }
    });

    const customerA = await createIdentity({
        shop: shopA,
        email: 'customer-a@launch.example.com',
        role: 'Customer',
        fullName: 'Customer A'
    });

    const customerB = await createIdentity({
        shop: shopB,
        email: 'customer-b@launch.example.com',
        role: 'Customer',
        fullName: 'Customer B'
    });

    const superAdmin = await createIdentity({
        shop: null,
        email: 'super-admin@launch.example.com',
        role: 'SuperAdmin',
        fullName: 'Super Admin',
        platformRole: 'SuperAdmin'
    });

    await Promise.all([
        setShopPlan({ shopId: shopA._id, plan: plans.pro }),
        setShopPlan({ shopId: shopB._id, plan: plans.pro })
    ]);

    const productA = await createProduct({
        shop: shopA,
        title: 'Shop A Product',
        slug: 'shop-a-product',
        sellingPrice: 1200,
        buyingPrice: 500,
        stock: 20,
        category: 'Shop A Category'
    });

    const productB = await createProduct({
        shop: shopB,
        title: 'Shop B Product',
        slug: 'shop-b-product',
        sellingPrice: 2400,
        buyingPrice: 900,
        stock: 20,
        category: 'Shop B Category'
    });

    const orderA = await createOrder({
        shop: shopA,
        customer: customerA.user,
        product: productA.product,
        variant: productA.variant
    });

    const orderB = await createOrder({
        shop: shopB,
        customer: customerB.user,
        product: productB.product,
        variant: productB.variant
    });

    await Promotion.create({
        shop_id: shopA._id,
        name: 'Shop A Save',
        code: 'SAVEA',
        type: 'PERCENTAGE',
        value: 10,
        minSubtotal: 0,
        isActive: true,
        perCustomerLimit: 10
    });

    await AnalyticsEvent.create([
        {
            shop_id: shopA._id,
            sessionId: 'launch-session-a',
            origin: 'storefront-v1',
            eventType: 'product_view',
            product_id: productA.product._id,
            value: 0
        },
        {
            shop_id: shopB._id,
            sessionId: 'launch-session-b',
            origin: 'storefront-v1',
            eventType: 'product_view',
            product_id: productB.product._id,
            value: 0
        }
    ]);

    await VendorVerification.create({
        shop_id: shopA._id,
        owner_id: vendorA.account._id,
        ownerModel: 'Account',
        status: 'approved',
        nidNumber: '1234567890123',
        nidName: 'Vendor Admin A',
        nidFrontUrl: 'https://res.cloudinary.com/demo/image/upload/private/nid-front.jpg',
        nidBackUrl: 'https://res.cloudinary.com/demo/image/upload/private/nid-back.jpg',
        verificationDeadline: new Date(Date.now() + 20 * 24 * 60 * 60 * 1000),
        submittedAt: new Date(),
        approvedAt: new Date()
    });

    return {
        shops: { shopA, shopB },
        plans,
        identities: { vendorA, vendorB, staffA, customerA, customerB, superAdmin },
        products: { productA, productB },
        orders: { orderA, orderB }
    };
};

const checkoutContexts = new Map();
const createLaunchSafetyContext = async (t) => {
    await connectTestDatabase();
    let server;
    try {
        await clearDatabase();
        server = await startTestServer();
        const data = await seedLaunchSafetyData();

        const makeAuthedClient = (identity) => createClient(
            server.baseUrl,
            createTokenCookie(identity)
        );

        const context = {
            ...server,
            data,
            client: () => createClient(server.baseUrl),
            makeAuthedClient,
            vendorAClient: () => makeAuthedClient(data.identities.vendorA),
            vendorBClient: () => makeAuthedClient(data.identities.vendorB),
            staffAClient: () => makeAuthedClient(data.identities.staffA),
            customerAClient: () => makeAuthedClient(data.identities.customerA),
            customerBClient: () => makeAuthedClient(data.identities.customerB),
            superAdminClient: () => makeAuthedClient(data.identities.superAdmin)
        };

        for (const shop of Object.values(data.shops)) checkoutContexts.set(String(shop._id), context);
        t.after(async () => {
            for (const shop of Object.values(data.shops)) checkoutContexts.delete(String(shop._id));
            try {
                await server.close();
                await clearDatabase();
            } finally {
                await closeTestDatabase();
            }
        });

        return context;
    } catch (error) {
        await server?.close();
        await closeTestDatabase().catch(() => {});
        throw error;
    }
};

const makeCheckoutPayload = ({ product, variant, promotionCode, shippingCost = 0, customerEmail = 'guest@launch.example.com' }) => ({
    subdomain: 'launchshopa',
    customer: {
        fullName: 'Guest Buyer',
        email: customerEmail,
        phone: '01711111111'
    },
    shippingZone: 'Inside Dhaka',
    shippingCost,
    shippingAddress: {
        fullName: 'Guest Buyer',
        phone: '01711111111',
        addressLine: '123 Launch Safety Road',
        city: 'Dhaka'
    },
    items: [{
        productId: product._id,
        variantId: variant._id,
        quantity: 1,
        price: 1,
        buyingPrice: 1,
        costPrice: 1,
        total: 1
    }],
    paymentMethod: 'COD',
    promotionCode,
    consent: {
        checkoutPolicyAccepted: true,
        version: 'launch_safety_v1'
    }
});

const addCheckoutProof = async ({ shop, payload, observeQuote, checkoutSessionId = `launch-${crypto.randomUUID()}` }) => {
    const phone = payload.shippingAddress?.phone || payload.shipping?.address?.phone || payload.customer?.phone;
    const otpResult = await createOtp({
        identifier: normalizeBDPhone(phone),
        channel: 'sms',
        purpose: PURPOSES.customerOrderPhone,
        metadata: {
            shopId: String(shop._id),
            checkoutSessionId,
            cartHash: buildCheckoutItemsHash(payload.items)
        },
        enforceCooldown: false
    });
    const verified = await verifyCheckoutPhoneOtp({
        shopId: shop._id,
        phone,
        checkoutSessionId,
        items: payload.items,
        otp: otpResult.otp
    });

    const body = { ...payload, checkoutSessionId, phoneVerificationToken: verified.verificationToken };
    // Exercise the real quote endpoint before submission. Invalid fixtures
    // still go through the order route so its denial is tested independently.
    const context = checkoutContexts.get(String(shop._id));
    if (context) {
        const guest = !!body.customer;
        const client = guest ? context.client() : shop.subdomain === 'launchshopb'
            ? context.customerBClient() : context.customerAClient();
        const finish = observeQuote?.();
        const response = await client.unsafePost('/api/storefront/' + shop.subdomain +
            '/checkout/quote' + (guest ? '' : '/account'), body);
        finish?.();
        if (response.status === 200) {
            assert.ok(response.body.quote?.token);
            body.checkoutQuote = response.body.quote.token;
        } else if (![400, 401, 403, 404, 409].includes(response.status)) {
            throw Error('Quote failed ' + response.status + ' ' + response.body.code);
        }
    }
    return body;
};

module.exports = {
    startTestServer, createClient,
    DEFAULT_PASSWORD,
    Account,
    InventoryLog,
    Order,
    Product,
    Promotion,
    Shop,
    User,
    addCheckoutProof,
    createProduct,
    createIdentity,
    createLaunchSafetyContext,
    makeCheckoutPayload,
    setShopPlan
};
