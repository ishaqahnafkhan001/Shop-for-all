const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {
  pathToFileURL
} = require('node:url');
const {
  loadRoutes,
  root
} = require('./helpers/atelier-routes.cjs');
const {
  getPrebuiltThemes,
  resolvePrebuiltTheme
} = require('@scaleup/storefront-theme/prebuilt');
let h, prices;
test.before(async () => {
  h = await loadRoutes();
  prices = await import(pathToFileURL(path.join(root, 'packages/storefront-renderer/normalizeProduct.js')));
});
// Controlled React hook runner: executes actual hooks/effects and cleanup, with no DOM.
// This does not replace browser or real database integration acceptance.
function hooks(t, context) {
  const slots = [];
  let cursor = 0;
  let pending = [];
  const same = (a, b) => a && b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  t.mock.method(h.React, 'useState', initial => {
    const index = cursor++;
    if (!(index in slots)) slots[index] = {
      value: typeof initial === 'function' ? initial() : initial
    };
    return [slots[index].value, next => {
      slots[index].value = typeof next === 'function' ? next(slots[index].value) : next;
    }];
  });
  t.mock.method(h.React, 'useRef', initial => {
    const index = cursor++;
    if (!(index in slots)) slots[index] = {
      current: initial
    };
    return slots[index];
  });
  t.mock.method(h.React, 'useMemo', (fn, deps) => {
    const index = cursor++;
    if (!same(slots[index]?.deps, deps)) slots[index] = {
      value: fn(),
      deps
    };
    return slots[index].value;
  });
  t.mock.method(h.React, 'useCallback', fn => fn);
  t.mock.method(h.React, 'useEffect', (fn, deps) => {
    const index = cursor++;
    if (!same(slots[index]?.deps, deps)) pending.push(() => {
      slots[index]?.cleanup?.();
      slots[index] = {
        deps,
        cleanup: fn()
      };
    });
  });
  if (context) t.mock.method(h.React, 'useContext', context);
  t.mock.method(h.React, 'use', value => value);
  return {
    render(fn) {
      cursor = 0;
      const value = fn();
      const effects = pending;
      pending = [];
      effects.forEach(fn => fn());
      return value;
    },
    unmount() {
      slots.forEach(slot => slot.cleanup?.());
    }
  };
}
const fixture = override => ({
  _id: 'aaaaaaaaaaaaaaaaaaaaaaa1',
  title: 'Test item',
  sellingPrice: 1200,
  pricing: {
    sellingPrice: 1200,
    buyingPrice: 10,
    discount: 10
  },
  discount: 10,
  variants: [{
    _id: 'bbbbbbbbbbbbbbbbbbbbbbb1',
    isActive: true,
    status: 'active',
    attributes: [],
    stock: 5,
    ...(override === undefined ? {} : {
      pricing: {
        price: override
      }
    })
  }]
});
function globalValue(t, name, value) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, {
    value,
    configurable: true,
    writable: true
  });
  t.after(() => descriptor ? Object.defineProperty(globalThis, name, descriptor) : delete globalThis[name]);
}
const walk = (node, fn) => {
  if (Array.isArray(node)) return node.forEach(n => walk(n, fn));
  if (!node || typeof node !== 'object') return;
  fn(node);
  walk(node.props?.children, fn);
};
const find = (node, predicate) => {
  let found;
  walk(node, n => {
    if (predicate(n)) found = n;
  });
  assert.ok(found, 'Expected rendered control');
  return found;
};
for (const [label, input, expected] of [['base only', {}, 1200], ['missing override', {
  cartPrice: undefined,
  finalPrice: 1080
}, 1080], ['zero snapshot', {
  cartPrice: 0,
  finalPrice: 1080
}, 0], ['zero final', {
  finalPrice: 0
}, 0], ['positive override', {
  cartPrice: 25
}, 25], ['zero base', {
  sellingPrice: 0
}, 0], ['null', {
  cartPrice: null,
  finalPrice: 1080
}, 1080], ['empty', {
  cartPrice: '  ',
  finalPrice: 1080
}, 1080], ['invalid', {
  cartPrice: 'broken',
  finalPrice: 1080
}, 1080], ['negative', {
  cartPrice: -1,
  finalPrice: 1080
}, 1080], ['infinite', {
  cartPrice: Infinity,
  finalPrice: 1080
}, 1080], ['boolean', {
  cartPrice: false,
  finalPrice: 1080
}, 1080], ['numeric string', {
  cartPrice: '0'
}, 0], ['missing all', {
  sellingPrice: undefined
}, 0]]) test('cart price: ' + label, () => assert.equal(prices.getCartItemPrice({
  sellingPrice: 1200,
  ...input
}), expected));
for (const [override, expected] of [[undefined, 1080], [null, 1080], [0, 0], [200, 180], ['', 1080], ['invalid', 1080]]) test('detail and refresh agree for override ' + String(override), () => {
  const product = fixture(override);
  const detail = prices.getProductPresentation(prices.normalizeProduct(product));
  assert.equal(detail.displayFinalPrice, expected);
  const item = {
    _id: product._id,
    variantId: product.variants[0]._id,
    cartPrice: 777,
    quantity: 2
  };
  const refreshed = prices.refreshCartItemPrice(item, product);
  assert.equal(prices.getCartItemPrice(refreshed), expected);
  assert.equal(refreshed.quantity, 2);
  assert.equal(prices.refreshCartItemPrice(item, {
    ...product,
    _id: 'foreign-product'
  }), item);
  assert.equal(prices.refreshCartItemPrice({
    ...item,
    variantId: 'foreign-variant'
  }, product).cartPrice, 777);
});
test('scheduled sale and zero base remain zero; normal scheduled discounts stay intact', () => {
  const product = fixture(200);
  product.scheduledSale = {
    discountType: 'fixed',
    discountValue: 20
  };
  assert.equal(prices.getProductPresentation(prices.normalizeProduct(product)).displayFinalPrice, 160);
  product.variants[0].pricing.price = 0;
  assert.equal(prices.getProductPresentation(prices.normalizeProduct(product)).displayFinalPrice, 0);
  assert.equal(prices.getProductPresentation(prices.normalizeProduct({
    ...fixture(),
    sellingPrice: 0,
    pricing: {
      sellingPrice: 0
    }
  })).displayFinalPrice, 0);
});
test('actual cart: quantity, mixed totals, persistence, reload and mounted tenant change preserve free item', async t => {
  const store = new Map();
  globalValue(t, 'localStorage', {
    getItem: key => store.get(key) || null,
    setItem: (key, value) => store.set(key, value)
  });
  const runtime = hooks(t);
  let tenant = 'tenant-a';
  const view = () => runtime.render(() => h.ui.CartProvider({
    subdomain: tenant
  })).props.value;
  view();
  await Promise.resolve();
  let cart = view();
  cart.addToCart({
    _id: 'p',
    variantId: 'free',
    title: 'Free',
    sellingPrice: 1200,
    cartPrice: 0,
    finalPrice: 0
  }, 2);
  cart = view();
  cart.addToCart({
    _id: 'p',
    variantId: 'paid',
    title: 'Paid',
    sellingPrice: 100,
    cartPrice: 90
  }, 3);
  cart = view();
  assert.equal(cart.cartTotal, 270);
  assert.equal(cart.cartItems.length, 2);
  cart.updateQuantity('p:free', 5);
  cart = view();
  assert.equal(cart.cartTotal, 270);
  assert.equal(cart.cartCount, 8);
  assert.equal(JSON.parse(store.get('shopforall_cart_tenant-a'))[0].cartPrice, 0);
  tenant = 'tenant-b';
  assert.equal(view().cartItems.length, 0);
  await Promise.resolve();
  assert.equal(view().cartTotal, 0);
  assert.equal(JSON.parse(store.get('shopforall_cart_tenant-b')).length, 0);
  tenant = 'tenant-a';
  view();
  await Promise.resolve();
  cart = view();
  assert.equal(cart.cartTotal, 270);
  assert.equal(cart.cartItems[0].quantity, 5);
  runtime.unmount();
});
test('product actions put selected zero override into cart and retain sale calculation', t => {
  const added = [];
  const runtime = hooks(t, ctx => ctx._currentValue || {
    addToCart: p => added.push(p)
  });
  let actions = runtime.render(() => h.ui.useStorefrontProductActions({
    subdomain: 'tenant-a'
  }));
  const product = fixture(0);
  actions.addProductToCart(product, {
    selectedVariant: product.variants[0]
  });
  assert.equal(added[0].sellingPrice, 0);
  assert.equal(added[0].cartPrice, 0);
  const paid = fixture(200);
  paid.scheduledSale = {
    discountType: 'fixed',
    discountValue: 20
  };
  actions.addProductToCart(paid, {
    selectedVariant: paid.variants[0]
  });
  assert.equal(added[1].cartPrice, 160);
  runtime.unmount();
});
test('checkout refresh ignores late tenant response and unmounted completion', async t => {
  const pending = [];
  t.mock.method(h.ui.API, 'get', url => new Promise(resolve => pending.push({
    url,
    resolve
  })));
  const runtime = hooks(t);
  let tenant = 'tenant-a';
  const items = [{
    _id: 'p'
  }];
  const view = () => runtime.render(() => h.ui.useCheckoutCartProducts({
    cartItems: items,
    subdomain: tenant
  }));
  view();
  tenant = 'tenant-b';
  const pendingView = view();
  assert.equal(pendingView.pending, true);
  assert.deepEqual(pendingView.products, {});
  pending[1].resolve({
    data: {
      data: [{
        _id: 'p',
        sellingPrice: 0
      }]
    }
  });
  await Promise.resolve();
  assert.equal(view().products.p.sellingPrice, 0);
  pending[0].resolve({
    data: {
      data: [{
        _id: 'p',
        sellingPrice: 999
      }]
    }
  });
  await Promise.resolve();
  assert.equal(view().products.p.sellingPrice, 0);
  runtime.unmount();
});
test('checkout totals and coupon payload keep zero with multiple items', async t => {
  const runtime = hooks(t);
  const items = [{
    _id: 'free',
    cartPrice: 0,
    sellingPrice: 1200,
    quantity: 4
  }, {
    _id: 'paid',
    cartPrice: 90,
    quantity: 2
  }];
  const total = items.reduce((sum, i) => sum + prices.getCartItemPrice(i) * i.quantity, 0);
  const totals = runtime.render(() => h.ui.useCheckoutTotals({
    cartTotal: total,
    quote: { originalCharge: 80 },
    promotionPreview: {
      discountAmount: 10
    }
  }));
  assert.equal(totals.subtotal, 180);
  assert.equal(totals.totalAmount, 250);
  runtime.unmount();
  globalValue(t, 'sessionStorage', {
    getItem: () => null
  });
  let payload;
  t.mock.method(h.ui.API, 'post', async (url, p) => {
    payload = p;
    return {
      data: {
        data: {
          discountAmount: 10
        }
      }
    };
  });
  const couponRuntime = hooks(t);
  const coupon = () => couponRuntime.render(() => h.ui.useCheckoutCoupon({
    cartItems: items,
    subtotal: total,
    subdomain: 'tenant-a'
  }));
  coupon().setPromotionCode('TEST');
  await coupon().handleApplyPromotion();
  assert.equal(payload.items[0].price, 0);
  assert.equal(payload.subtotal, 180);
  couponRuntime.unmount();
});
for (const preset of [...getPrebuiltThemes(), {
  id: 'atelier-editorial'
}]) test(preset.id + ': actual cart and checkout render zero price', () => {
  const item = {
    _id: 'p',
    cartItemId: 'p:v',
    title: 'Free item',
    pricing: {
      sellingPrice: 1200,
      discount: 10
    },
    selectedVariant: {
      pricing: {
        price: 0
      }
    },
    cartPrice: 0,
    finalPrice: 0,
    sellingPrice: 1200,
    quantity: 2,
    images: []
  };
  const presentationVariant = preset.id === 'atelier-editorial' ? 'atelier-editorial' : 'default';
  const props = {
    presentationVariant,
    cartItems: [item],
    subtotal: 0,
    shipping: 80,
    total: 80,
    totalSavings: 0,
    getCartImageUrl: () => '',
    recommendations: [],
    productActions: {},
    themedProductCard: {}
  };
  const cart = h.render(h.React.createElement(h.ui.CartView, props));
  assert.match(cart, /৳ 0/);
  assert.doesNotMatch(cart, /৳ 1200/);
  const checkout = h.render(h.React.createElement(h.ui.CheckoutOrderSummary, {
    ...props,
    productsDetails: {},
    visiblePolicies: [],
    checkoutBranding: {},
    promotionCode: '',
    finalShippingCost: 80,
    totalAmount: 80
  }));
  assert.match(checkout, /৳0<\/p>/);
  assert.doesNotMatch(checkout, /1200/);
});
function otpSetup(t) {
  t.mock.timers.enable({
    apis: ['Date', 'setInterval'],
    now: new Date('2026-10-20T00:00:00Z')
  });
  const runtime = hooks(t);
  t.after(() => runtime.unmount());
  let resetKey = 'a';
  let tenant = 'tenant-a';
  let phone = '01712345678';
  const requests = [];
  t.mock.method(h.ui.API, 'post', (url, payload) => new Promise((resolve, reject) => requests.push({
    url,
    payload,
    resolve,
    reject
  })));
  const view = () => runtime.render(() => h.ui.useCheckoutPhoneOtp({
    subdomain: tenant,
    resetKey,
    phone
  }));
  return {
    runtime,
    requests,
    view,
    change: key => {
      resetKey = key;
    },
    changeTenant: value => {
      tenant = value;
    },
    phone: value => {
      phone = value;
    },
    send: () => view().sendOtp({
      phone,
      items: [{
        productId: 'p',
        variantId: 'v',
        quantity: 1
      }]
    }),
    accept(i = 0) {
      requests[i].resolve({
        data: {
          maskedPhone: '017****5678',
          expiresAt: new Date(Date.now() + 300000).toISOString(),
          resendAvailableAt: new Date(Date.now() + 60000).toISOString()
        }
      });
    },
    fail(i, message, extra = {}) {
      requests[i].reject({
        response: {
          data: {
            error: message,
            ...extra
          }
        }
      });
    },
    async ready() {
      const p = this.send();
      this.accept();
      await p;
      return view();
    }
  };
}
test('OTP initial send, duplicate clicks, server cooldown, resend and cleanup', async t => {
  const x = otpSetup(t);
  const clearTimer = t.mock.method(globalThis, 'clearInterval');
  const first = x.send();
  const duplicate = x.send();
  assert.equal(x.requests.length, 1);
  assert.equal(x.view().sending, true);
  assert.equal(await duplicate, null);
  x.accept();
  await first;
  let otp = x.view();
  assert.equal(otp.codeSent, true);
  assert.equal(otp.cooldownSeconds, 60);
  assert.equal(await x.send(), null);
  x.change('cart-changed');
  assert.equal(x.view().codeSent, false);
  assert.equal(x.view().cooldownSeconds, 60);
  t.mock.timers.tick(60000);
  assert.equal(x.view().cooldownSeconds, 0);
  const resend = x.send();
  x.accept(1);
  await resend;
  otp = x.view();
  assert.equal(otp.otp, '');
  assert.equal(otp.cooldownSeconds, 60);
  const clearedBefore = clearTimer.mock.callCount();
  x.runtime.unmount();
  assert.ok(clearTimer.mock.callCount() > clearedBefore);
  t.mock.timers.tick(300000);
});
test('OTP rate limit and transport failure show error without an uncontrolled retry', async t => {
  const x = otpSetup(t);
  const send = x.send();
  x.fail(0, 'Please wait', {
    retryAfterSeconds: 37
  });
  await send;
  assert.equal(x.view().cooldownSeconds, 37);
  assert.match(x.view().error, /Please wait/);
  assert.equal(await x.send(), null);
  t.mock.timers.tick(37000);
  const retry = x.send();
  x.requests[1].reject(new Error('Network down'));
  await retry;
  assert.match(x.view().error, /Could not send/);
  assert.equal(x.requests.length, 2);
  assert.equal(x.view().sending, false);
  x.runtime.unmount();
});
test('OTP numeric paste, invalid, expired and correct proof stay server-bound', async t => {
  const x = otpSetup(t);
  await x.ready();
  x.view().setOtp('a12 3456z7');
  assert.equal(x.view().otp, '123456');
  const verify = () => x.view().verifyOtp({
    phone: '01712345678',
    items: [{
      productId: 'p',
      variantId: 'v',
      quantity: 1
    }]
  });
  let pending = verify();
  assert.equal(await verify(), null);
  x.fail(1, 'Invalid or expired verification code.');
  assert.equal(await pending, null);
  assert.equal(x.view().verified, false);
  pending = verify();
  x.requests[2].resolve({
    data: {
      phoneVerificationToken: 'mock-proof',
      expiresAt: new Date(Date.now() + 600000).toISOString()
    }
  });
  await pending;
  assert.equal(x.view().verified, true);
  assert.equal(x.requests[2].payload.checkoutSessionId, x.requests[0].payload.checkoutSessionId);
  x.change('different-phone-cart');
  assert.equal(x.view().phoneVerificationToken, '');
  assert.equal(x.view().otp, '');
  x.change('a');
  t.mock.timers.tick(600000);
  assert.equal(x.view().verified, false);
  assert.equal(x.view().expired, true);
  assert.equal(await verify(), null);
  assert.equal(x.requests.length, 3);
  x.runtime.unmount();
});
test('OTP stale request or unmounted response never supplies an order proof', async t => {
  const x = otpSetup(t);
  await x.ready();
  x.view().setOtp('123456');
  const pending = x.view().verifyOtp({
    phone: '01712345678',
    items: []
  });
  x.change('different');
  x.view();
  x.requests[1].resolve({
    data: {
      phoneVerificationToken: 'stale',
      expiresAt: new Date(Date.now() + 600000).toISOString()
    }
  });
  assert.equal(await pending, null);
  assert.equal(x.view().verified, false);
  x.runtime.unmount();
});
test('active OTP dialog exposes resend states, sanitizes pasted input and preserves busy restrictions', () => {
  const base = {
    open: true,
    state: 'otp_input',
    otp: '123456',
    onCancel() {},
    onSendCode() {},
    onResendCode() {},
    onVerifyCode() {},
    setOtp() {},
    cooldownSeconds: 60
  };
  for (const presentationVariant of ['default', 'atelier-editorial']) {
    const html = h.render(h.React.createElement(h.ui.CheckoutOtpModal, {
      ...base,
      presentationVariant
    }));
    assert.match(html, /Resend in 60s/);
    assert.match(html, /autoComplete="one-time-code"/);
    const expired = h.render(h.React.createElement(h.ui.CheckoutOtpModal, {
      ...base,
      presentationVariant,
      cooldownSeconds: 0,
      expired: true
    }));
    assert.match(expired, /Verification code expired/);
    assert.match(expired, /Resend code/);
  }
  let value;
  const node = h.ui.CheckoutOtpModal({
    ...base,
    presentationVariant: 'default',
    setOtp: v => {
      value = v;
    }
  }).props.render();
  find(node, n => n.props?.id === 'checkout-modal-otp').props.onChange({
    target: {
      value: '12a3456z'
    }
  });
  assert.equal(value, '123456');
  const busy = h.ui.CheckoutOtpModal({
    ...base,
    presentationVariant: 'default',
    sending: true
  }).props.render();
  let enabled = 0;
  walk(busy, n => {
    if (n.type === 'button' && !n.props.disabled) enabled++;
  });
  assert.equal(enabled, 0);
});
const Module = require('node:module');
const adminRequire = Module.createRequire(path.join(root, 'ecommerce-admin/package.json'));
const parse = adminRequire('@babel/parser').parse;
function sourceFunction(relative, name, context) {
  const source = fs.readFileSync(path.join(root, relative), 'utf8');
  const ast = parse(source, {
    sourceType: 'unambiguous',
    plugins: ['jsx']
  });
  for (const statement of ast.program.body) {
    const assignment = statement.expression;
    if (assignment?.type === 'AssignmentExpression' && assignment.left.object?.name === 'exports' && assignment.left.property?.name === name) return vm.runInNewContext('(' + source.slice(assignment.right.start, assignment.right.end) + ')', context);
  }
  throw Error('Missing actual function ' + name);
}
for (const audience of ['guest', 'customer']) for (const [override, expected] of [[undefined, 1080], [null, 1080], [0, 0], [200, 180]]) test(audience + ' actual order controller ignores client prices; override ' + override, async t => {
    const originalSecret = process.env.JWT_SECRET;
    const originalCheckoutKeys = process.env.SFA_CHECKOUT_KEYS;
    const originalProof = process.env.SFA_PROOF_KEYS;
    process.env.SFA_PROOF_KEYS = JSON.stringify({ active: 'proof', keys: {
        proof: require('node:crypto').randomBytes(32).toString('hex')
    } });
    process.env.SFA_CHECKOUT_KEYS = JSON.stringify({ active: 'fixture', keys: {
        fixture: require('node:crypto').randomBytes(32).toString('hex')
    } });
    process.env.JWT_SECRET = require('node:crypto').randomBytes(32).toString('hex');
    t.after(() => {
        if (originalProof == null) delete process.env.SFA_PROOF_KEYS;
        else process.env.SFA_PROOF_KEYS = originalProof;
        if (originalCheckoutKeys == null) delete process.env.SFA_CHECKOUT_KEYS;
        else process.env.SFA_CHECKOUT_KEYS = originalCheckoutKeys;
        if (originalSecret == null) delete process.env.JWT_SECRET;
        else process.env.JWT_SECRET = originalSecret;
    });
  const shopId = 'ccccccccccccccccccccccc1';
  const product = fixture(override);
  product.isActive = true;
  product.status = 'Published';
  product.shop_id = shopId;
  product.variants[0].inventory = { reservedStock: 0 };
  product.variants.id = id => product.variants.find(v => v._id === id);
  const user = {
    _id: 'ddddddddddddddddddddddd1',
    fullName: 'Test',
    email: 'test@example.invalid',
    status: 'Active'
  };
  const queries = [];
  const writes = [];
  let committed = false;
  let proofConsumed = false;
  const session = {
    startTransaction() {},
    async commitTransaction() {
      committed = true;
    },
    async abortTransaction() {},
    inTransaction: () => !committed,
    async endSession() {}
  };
  const writeMethod = audience === 'guest' ? 'insertMany' : 'create';
  const assertWrite = (records, options) => {
    assert.equal(records.length, 1);
    assert.equal(options.session, session);
    assert.ok(session.inTransaction());
    if (audience === 'guest') {
      assert.equal(options.ordered, true);
      assert.ok(!options.lean);
    }
  };
  const query = value => ({
    session: async () => value,
    select() {
      return this;
    }
  });
  const context = {
    console: {
      error() {}
    },
    mongoose: {
      startSession: async () => session
    },
    getPublicShopBySubdomain: async () => ({
      _id: shopId
    }),
    normalizeBDPhone: p => p,
    User: {
      findOne: () => query(user),
      findById: () => query(user)
    },
    require(id) {
      if (id === '../services/billing/orderAccess') return { authorizeSale: async (tenant, tx) => {
        assert.equal(tenant, shopId);
        assert.equal(tx, session);
        return { scheduledSales: true, assertCurrent: () => assert.equal(committed, false), fence: async () => assert.equal(committed, false) };
      } };
      assert.equal(id, '../services/checkout/checkoutCatalog');
      const catalog = { exports:{} };
      vm.runInNewContext(fs.readFileSync(require.resolve(id), 'utf8'), {
        module: catalog,
        require(name) {
          assert.equal(name, '../../models/Product');
          return { base: require('mongoose'), hydrate: row => row, find(filter, projection, options) {
            assert.equal(options.lean, true);
            assert.match(projection, /variants/);
            queries.push(filter);
            assert.ok(options.timeoutMS > 0);
            assert.equal(filter.isDeleted, false);
            assert.deepEqual(Array.from(filter._id.$in), [product._id]);
            return { session: async tx => {
              assert.equal(tx, session);
              return filter.shop_id === shopId ? [product] : [];
            } };
          } };
        }
      });
      return catalog.exports;
    },
    Order: {
      findOne: () => query(null),
      [writeMethod]: async (records, options) => {
        assertWrite(records, options);
        writes.push(...records);
        return records.map(r => ({
          ...r,
          _id: 'eeeeeeeeeeeeeeeeeeeeeee1'
        }));
      }
    },
    InventoryLog: {
      insertMany: async () => {}
    },
    ConsentLog: {
      [writeMethod]: async (records, options) => {
        assertWrite(records, options);
        assert.equal(records[0].order_id, 'eeeeeeeeeeeeeeeeeeeeeee1');
      }
    },
    consumeCheckoutPhoneProof: async () => {
      proofConsumed = true;
      return { proofUntil: new Date(Date.now() + 10000) };
    },
    decrementCheckoutStock: async args => {
      assert.equal(proofConsumed, true);
      assert.equal(args.session, session);
      assert.equal(args.cart.lines.length, 1);
      return [{ beforeStock: 5, afterStock: 3 }];
    },
    getScheduledSaleLinePrice: async () => null,
    enqueueOrderReceipt: async () => {},
    enqueueLowStockAlertsForLogs: async () => {},
    reportingCache: { delPattern: async () => {} },
    notifyNewOrder() {},
    ...require('../services/checkout/checkoutExecution'),
    ...require('../services/checkout/checkoutIdentity'),
    executeCheckout: require('../services/checkout/checkoutExecution').execution({
      start: async () => session,
      find: async () => null,
      notify: async ({ session: tx }) => assert.equal(tx, session),
      reserve: async (id, order) => assert.equal(order._id, 'eeeeeeeeeeeeeeeeeeeeeee1'),
      beginCommit: async id => assert.ok(id.operationId),
      confirm: async () => {},
      checkBuyer: async () => user
    }).run,
    checkAuthenticatedBuyer: async () => user,
    createGuestCustomer: async () => user,
    buildCheckoutIdentity: () => ({ mode: audience === 'guest' ? 'guest' : 'account' }),
    notifyOrderCreated() {},
    logAudit: async () => {},
    sanitizeOrderForCustomer: o => o,
    getOrderShippingRate: async ({ shopId: quotedShopId, district, token, session: orderSession }) => {
      assert.equal(quotedShopId, shopId);
      assert.equal(district, 'Dhaka');
      assert.equal(token, 'fixture-quote');
      assert.equal(orderSession, session);
      return { ruleId: 'inside', zone: 'Inside Dhaka district', originalCharge: 80, configurationVersion: 1, district, currency: 'BDT' };
    },
    ...require('../services/orders/orderPricingService'),
    ...require('../services/orders/reportingMetrics'),
    ...require('../services/orders/codPolicy'),
    guestPaymentSchema: require('../validations/orderValidation').guestPaymentSchema,
    createOrderSchema: require('../validations/orderValidation').createOrderSchema
  };
  const file = require.resolve('../services/checkout/agreement');
  const commerce = { exports: {} };
  const local = require('node:module').createRequire(file);
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
    module: commerce, Buffer, require(name) {
      if (name === '../billing/orderAccess' || name === './checkoutCatalog') return context.require('../services/' +
        (name === './checkoutCatalog' ? 'checkout/checkoutCatalog' : 'billing/orderAccess'));
      if (name === '../sales/scheduledSaleService') return context;
      return local(name);
    }
  });
  context.destination = commerce.exports.destination;
  context.agreement = async args => {
    const preview = await commerce.exports.agreement({ ...args, preview: true });
    assert.equal(preview.totalPaisa, (expected * 2 + 80) * 100);
    return commerce.exports.agreement({ ...args, body: { ...args.body, checkoutQuote: preview.token } });
  };
  context.redeemPromotion = async ({ promotionSnapshot }) => assert.equal(promotionSnapshot, null);
  const body = {
    subdomain: 'tenant-a',
    customer: {
      fullName: 'Test',
      email: user.email,
      phone: '01712345678'
    },
    shippingZone: 'Inside Dhaka',
    shippingAddress: 'Test address, Inside Dhaka',
    items: [{
      product: product._id,
      productId: product._id,
      variantId: product.variants[0]._id,
      quantity: 2,
      price: -999999
    }],
    shipping: {
      zone: 'Inside Dhaka district',
      quoteToken: 'fixture-quote',
      address: {
        fullName: 'Test',
        phone: '01712345678',
        addressLine: 'Test address',
        city: 'Dhaka'
      }
    },
    payment: {
      method: 'COD'
    },
    consent: {
      checkoutPolicyAccepted: true,
      marketingEmailOptIn: false
    },
    checkoutSessionId: 'test-session-123456789',
    phoneVerificationToken: 'test-proof-123456789012345678901234567890',
    idempotencyKey: 'test-order',
    totalAmount: 1
  };
  if (audience === 'customer') {
    delete body.subdomain;
    delete body.customer;
    delete body.shippingZone;
    delete body.shippingAddress;
    delete body.totalAmount;
    body.items = body.items.map(({
      product,
      price,
      ...i
    }) => i);
  }
  const req = {
    body,
    tenantId: shopId,
    user,
    headers: {},
    get: () => '',
    ip: '127.0.0.1'
  };
  const res = {
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    }
  };
  const fn = sourceFunction('ecommerce-backend/backend/controllers/' + (audience === 'guest' ? 'publicController.js' : 'orderController.js'), audience === 'guest' ? 'createPublicOrder' : 'createOrder', context);
  await fn(req, res);
  assert.equal(res.statusCode, 201, JSON.stringify(res.body));
  assert.equal(committed, true);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].items[0].price, expected);
  assert.equal(writes[0].pricing.subtotal, expected * 2);
  assert.equal(writes[0].shipping.rateSnapshot.finalCharge, 80);
  assert.equal(writes[0].pricing.total, expected * 2 + 80);
  assert.equal(res.body.total, expected * 2 + 80);
  assert.equal(queries[0].shop_id, shopId);
});
test('checkout cooldown metadata is forwarded without changing provider or OTP limits', async () => {
  const otpFile = fs.readFileSync(path.join(root, 'ecommerce-backend/backend/services/checkout/checkoutOtpService.js'), 'utf8');
  let smsCalls = 0;
  const otpModule = {
    exports: {}
  };
  vm.runInNewContext(otpFile, {
    module: otpModule,
    require: id => {
      if (id === 'crypto') return require('node:crypto');
      if (id === '../otpService') return {
        PURPOSES: {
          customerOrderPhone: 'customer_order_phone'
        },
        createOtp: async () => ({
          success: false,
          code: 'OTP_RESEND_COOLDOWN',
          retryAfterSeconds: 37,
          error: 'Please wait'
        })
      };
      if (id === '../sms/smsProviderService') return {
        sendSms: async () => {
          smsCalls++;
        },
        SmsProviderError: class extends Error {}
      };
      if (id === '../../utils/phoneUtils') return {
        normalizeBDPhone: p => p
      };
      throw Error('Unmocked import ' + id);
    }
  });
  const result = await otpModule.exports.sendCheckoutPhoneOtp({
    shop: {
      _id: 'shop'
    },
    phone: '01712345678',
    checkoutSessionId: 'session',
    items: [{
      productId: 'p',
      quantity: 1
    }]
  }).catch(e => e);
  assert.equal(result.statusCode, 429);
  assert.equal(result.retryAfterSeconds, 37);
  assert.equal(smsCalls, 0);
  const controllerModule = {
    exports: {}
  };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'ecommerce-backend/backend/controllers/checkoutOtpController.js'), 'utf8'), {
    exports: controllerModule.exports,
    require: id => {
      if (id === '../models/Shop') return {
        findById: () => ({
          select: () => ({
            lean: async () => ({
              _id: 'shop'
            })
          })
        })
      };
      if (id === '../services/auditLogService') return {
        logAudit: async () => {}
      };
      if (id === '../services/identity/apiConfiguration') return { validateCheckoutConfiguration() {} };
      if (id === '../services/checkout/checkoutOtpService') return {
        ...otpModule.exports,
        sendCheckoutPhoneOtp: async () => {
          throw result;
        }
      };
      throw Error('Unmocked import ' + id);
    }
  });
  const res = {
    status(code) {
      this.code = code;
      return this;
    },
    json(body) {
      this.body = body;
    }
  };
  await controllerModule.exports.sendCheckoutOtp({
    tenantId: 'shop',
    body: {}
  }, res);
  assert.equal(res.code, 429);
  assert.equal(res.body.retryAfterSeconds, 37);
});
test('verification retry is bounded, tenant-scoped, and rechecks suspension instead of bypassing it', async () => {
  const file = fs.readFileSync(path.join(root, 'ecommerce-backend/backend/middlewares/vendorVerificationGuard.js'), 'utf8');
  const req = {
    tenantId: 'tenant-a',
    user: {
      id: 'owner'
    }
  };
  let calls = 0,
    next = 0;
  const exported = {};
  vm.runInNewContext(file, {
    exports: exported,
    console: {
      error() {}
    },
    require: () => ({
      current: () => ({shopId: req.tenantId}),
      findById: tenant => ({select: () => ({lean: async () => {
        assert.equal(tenant, req.tenantId);
        if (++calls === 1) throw Object.assign(new Error('Stale'), {name: 'VersionError'});
        return {suspended:true};
      }})}),
      findOne: scope => ({select: () => ({lean: async () => {
        assert.equal(scope.shop_id, req.tenantId);
        return null;
      }})}),
      verificationBlocked: shop => shop.suspended
    })
  });
  const res = {
    status(code) {
      this.code = code;
      return this;
    },
    json(body) {
      this.body = body;
    }
  };
  await exported.blockVerificationSuspendedShop(req, res, () => next++);
  assert.equal(calls, 2);
  assert.equal(next, 0);
  assert.equal(res.code, 403);
  calls = 0;
  const fail = {};
  vm.runInNewContext(file, {
    exports: fail,
    console: {
      error() {}
    },
    require: () => ({
      current: () => ({shopId: req.tenantId}),
      findOne: () => ({select: () => ({lean: async () => null})}),
      findById: () => ({select: () => ({lean: async () => {
        calls++;
        throw Object.assign(new Error('Still stale'), {name: 'VersionError'});
      }})})
    })
  });
  await fail.blockVerificationSuspendedShop(req, res, () => next++);
  assert.equal(calls, 2);
  assert.equal(res.code, 503);
  assert.equal(next, 0);
});
for (const audience of ['guest', 'customer']) test(audience + ' checkout: verification gates order, reopen retains cooldown, duplicate verification places once',
  t => checkoutConfirmation(t, audience));
test('FE-02 final rejection removes a free delivery estimate without losing the typed code or cart',
  t => checkoutConfirmation(t, 'guest', true));

async function checkoutConfirmation(t, audience, expiredCoupon = false) {
  const product = fixture(0);
  const cartItems = [{
    ...product,
    variantId: product.variants[0]._id,
    cartItemId: product._id + ':' + product.variants[0]._id,
    cartPrice: 0,
    finalPrice: 0,
    quantity: 2
  }];
  let clears = 0;
  const cart = {
    cartItems,
    cartTotal: 0,
    clearCart: () => clears++,
    updateQuantity() {},
    removeFromCart() {}
  };
  const environment = {
    theme: resolvePrebuiltTheme({
      presetId: 'atelier-editorial'
    }),
    tenant: 'tenant-a',
    user: audience === 'customer' ? {
      _id: 'customer',
      role: 'Customer'
    } : null
  };
  globalValue(t, 'sessionStorage', {
    getItem: () => null,
    removeItem() {}
  });
  const requests = [];
  let finishOrder;
  t.mock.method(h.ui.API, 'get', async (url, options) => {
    if (url.endsWith('/shipping/rates')) return { data: { data: { districts: ['Dhaka'] } } };
    if (url.endsWith('/shipping/quote')) {
      assert.equal(options.params.district, 'Dhaka');
      return { data: { data: { district: 'Dhaka', zone: 'Inside Dhaka district', originalCharge: 80, token: 'fixture-quote' } } };
    }
    return { data: { data: [product] } };
  });
  t.mock.method(h.ui.API, 'post', async (url, payload) => {
    requests.push({
      url,
      payload
    });
    if (url.endsWith('/send-otp')) return {
      data: {
        maskedPhone: '017****5678',
        resendAvailableAt: new Date(Date.now() + 60000).toISOString(),
        expiresAt: new Date(Date.now() + 300000).toISOString()
      }
    };
    if (url.endsWith('/verify-otp')) return {
      data: {
        phoneVerificationToken: 'mock-proof',
        expiresAt: new Date(Date.now() + 600000).toISOString()
      }
    };
    if (expiredCoupon && url.endsWith('/validate')) {
      return { data: { data: { discountAmount: 0, freeShipping: true } } };
    }
    if (url.endsWith('/checkout/quote' + (audience === 'customer' ? '/account' : ''))) {
      return { data: { quote: { token: 'agreed', totalPaisa: expiredCoupon ? 0 : 8000, expiresAt: Date.now() + 60000 } } };
    }
    if (url.endsWith('/orders')) return new Promise(resolve => {
      finishOrder = () => resolve(expiredCoupon ? { status: 400, data: { code: 'INVALID_PROMOTION' } } : {
        status: 201,
        data: {
          orderId: 'order-id'
        }
      });
    });
    throw Error('Unmocked POST');
  });
  const runtime = hooks(t, ctx => ctx._currentValue === undefined ? cart : environment);
  t.after(() => runtime.unmount());
  const view = () => runtime.render(() => h.ui.CheckoutPage({
    params: {
      subdomain: 'tenant-a'
    }
  }));
  let tree = view();
  const fields = find(tree, n => typeof n.props?.onInputChange === 'function');
  for (const [name, value] of Object.entries({
    fullName: 'Test',
    email: 'test@example.invalid',
    phone: '01712345678',
    address: 'Test address',
    city: 'Dhaka'
  })) fields.props.onInputChange({
    target: {
      name,
      value
    }
  });
  tree = view();
  await Promise.resolve();
  tree = view();
  find(tree, n => typeof n.props?.setPolicyAccepted === 'function').props.setPolicyAccepted(true);
  tree = view();
  const submit = () => find(view(), n => typeof n.props?.onSubmit === 'function').props.onSubmit({
    preventDefault() {}
  });
  await submit();
  assert.equal(requests.length, 0, 'No order or OTP should auto-send before confirmation');
  let modal = find(view(), n => typeof n.props?.onVerifyCode === 'function');
  assert.equal(modal.props.open, true);
  await modal.props.onSendCode();
  modal = find(view(), n => typeof n.props?.onVerifyCode === 'function');
  assert.equal(modal.props.cooldownSeconds, 60);
  modal.props.onCancel();
  assert.equal(find(view(), n => typeof n.props?.onVerifyCode === 'function').props.open, false);
  await submit();
  modal = find(view(), n => typeof n.props?.onVerifyCode === 'function');
  assert.equal(modal.props.state, 'otp_input');
  assert.equal(modal.props.cooldownSeconds, 60);
  const summary = () => find(view(), n => typeof n.props?.onApplyPromotion === 'function').props;
  if (expiredCoupon) {
    summary().setPromotionCode('SHIP');
    await summary().onApplyPromotion();
    assert.equal(summary().finalShippingCost, 0);
    assert.equal(summary().totalAmount, 0);
    assert.equal(summary().promotionMessage.type, 'success');
  }
  modal.props.setOtp('123456');
  modal = find(view(), n => typeof n.props?.onVerifyCode === 'function');
  const first = modal.props.onVerifyCode();
  const duplicate = modal.props.onVerifyCode();
  await duplicate;
  await first;
  assert.equal(requests.filter(r => r.url.includes('/checkout/quote')).length, 1);
  assert.equal(requests.filter(r => r.url.endsWith('/orders')).length, 0);
  const review = find(view(), n => n.props?.agreement?.quote?.token === 'agreed');
  const confirmed = review.props.onConfirm();
  await review.props.onConfirm();
  const orders = requests.filter(r => r.url.endsWith('/orders'));
  assert.equal(orders.length, 1);
  assert.equal(orders[0].payload.checkoutQuote, 'agreed');
  assert.equal(orders[0].payload.phoneVerificationToken, 'mock-proof');
  assert.equal(orders[0].payload.shipping.quoteToken, 'fixture-quote');
  assert.equal(orders[0].payload.shipping.address.city, 'Dhaka');
  assert.equal(orders[0].payload.consent.marketingEmailOptIn, false);
  if (audience === 'guest') {
    assert.equal(orders[0].payload.items[0].price, 0);
    assert.equal(orders[0].payload.totalAmount, expiredCoupon ? 0 : 80);
  } else assert.equal(orders[0].payload.items[0].price, undefined);
  assert.equal(clears, 0);
  finishOrder();
  await confirmed;
  if (expiredCoupon) {
    assert.equal(clears, 0);
    assert.equal(summary().promotionCode, 'SHIP');
    assert.equal(summary().finalShippingCost, 80);
    assert.equal(summary().totalAmount, 80);
    assert.equal(summary().promotionMessage, null);
    assert.equal(requests.filter(r => r.url.endsWith('/orders')).length, 1);
    return;
  }
  assert.equal(clears, 1);
}
test('OTP responses from a previous tenant are ignored even with identical checkout reset keys', async t => {
  const x = otpSetup(t);
  const pending = x.send();
  x.changeTenant('tenant-b');
  x.view();
  x.accept();
  assert.equal(await pending, null);
  assert.equal(x.view().codeSent, false);
  assert.equal(x.view().phoneVerificationToken, '');
  x.runtime.unmount();
});

test('FE-01 Quick Add waits for a choice and adds exactly the selected eligible option', async t => {
  const added = [];
  const runtime = hooks(t, ctx => ctx._currentValue || { addToCart: p => added.push(p) });
  const view = () => runtime.render(() => h.ui.useStorefrontProductActions({ subdomain: 'tenant-a' }));
  const product = fixture(200);
  product.variants[0].attributes = [{ name: 'Colour', value: 'Blue' }];
  product.variants.push({ ...fixture(0).variants[0], _id: 'bbbbbbbbbbbbbbbbbbbbbbb2',
    attributes: [{ name: 'Colour', value: 'Gold' }] });
  await view().addProductToCart(product);
  assert.equal(added.length, 0);
  const picker = view().variantPicker.props;
  assert.equal(picker.open, true);
  picker.onSelectVariant(picker.product.variants[1]);
  assert.equal(added.length, 1);
  assert.equal(added[0].variantId, product.variants[1]._id);
  assert.equal(added[0].selectedVariant.attributes[0].value, 'Gold');
  assert.equal(added[0].cartPrice, 0);
  assert.equal(view().variantPicker.props.open, false);
  runtime.unmount();
});

test('FE-02 edited email, code and cart invalidate estimates and late preview responses', async t => {
  globalValue(t, 'sessionStorage', { getItem: () => null });
  const runtime = hooks(t);
  let email = 'a@example.invalid', quantity = 1, finish;
  t.mock.method(h.ui.API, 'post', () => new Promise(resolve => {
    finish = () => resolve({ data: { data: { discountAmount: 2, identityPending: true } } });
  }));
  const view = () => runtime.render(() => h.ui.useCheckoutCoupon({
    cartItems: [{ _id: 'a', variantId: 'b', cartPrice: 20, quantity }],
    subtotal: 20 * quantity, customerEmail: email, subdomain: 'tenant-a'
  }));
  view().setPromotionCode('FIRST');
  const apply = async () => {
    const pending = view().handleApplyPromotion();
    finish();
    await pending;
    assert.equal(view().promotionPreview.discountAmount, 2);
  };
  await apply();
  email = 'b@example.invalid';
  assert.equal(view().promotionPreview, null);
  email = 'a@example.invalid';
  assert.equal(view().promotionPreview, null);
  await apply();
  quantity = 2;
  assert.equal(view().promotionPreview, null);
  const late = view().handleApplyPromotion();
  view().setPromotionCode('OTHER');
  finish();
  await late;
  assert.equal(view().promotionPreview, null);
  runtime.unmount();
});

test('FE-03 a missing batch response or missing option blocks checkout until verified', async t => {
  const runtime = hooks(t);
  let response;
  t.mock.method(h.ui.API, 'get', async () => ({ data: { data: response } }));
  const product = fixture(0);
  const view = () => runtime.render(() => h.ui.useCheckoutCartProducts({
    subdomain: 'tenant-a', cartItems: [{ _id: product._id, variantId: product.variants[0]._id, quantity: 1 }]
  }));
  assert.equal(view().pending, true);
  await Promise.resolve();
  assert.match(view().error, /verify/);
  response = [];
  view().refresh();
  assert.equal(view().pending, true);
  await Promise.resolve();
  assert.match(view().error, /unavailable/);
  response = [product];
  view().refresh();
  assert.equal(view().pending, true);
  await Promise.resolve();
  assert.ok(!view().error && !view().pending);
  runtime.unmount();
});
