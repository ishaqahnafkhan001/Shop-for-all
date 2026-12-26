const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {
  loadRoutes,
  root
} = require('./helpers/atelier-routes.cjs');
const {
  getPrebuiltTheme,
  resolvePrebuiltTheme
} = require('@scaleup/storefront-theme/prebuilt');
const frozen = require('./fixtures/atelier-legacy/phase4-markup-sha256.json');
const {normalizeTheme,mergeThemePatch,getThemeCssVars} = require('@scaleup/storefront-theme');
let h;
test.before(async () => {
  h = await loadRoutes();
});
// Retired designs must keep rendering without restoring a selectable preset.
const snapshots = require('./fixtures/atelier-legacy/contracts.json');
const theme = id => !getPrebuiltTheme(id) ?
  structuredClone(snapshots.find(row => row.id === id).rawPublishedSnapshot) : resolvePrebuiltTheme({
  presetId: id,
  appliedAt: '2026-01-01T00:00:00Z'
});
const render = (page, extra = {}) => h.render(h.React.createElement(h.ui.Phase4Case, {
  page,
  theme: theme('atelier-editorial'),
  ...extra
}));
for (const preset of snapshots) for (const page of ['cart', 'checkout', 'policy', 'account', 'register', 'reset', 'dashboard', 'profile', 'security', 'vendor', 'track', 'otp', 'policy-index']) test(preset.id + '/' + page + ': matches the legacy preset markup snapshot', async () => {
  const candidate = theme(preset.id);
  let view;
  if (page === 'policy-index') {
    h.ui.setFixtureEnvironment({
      theme: candidate,
      tenant: 'atelier-test-a'
    });
    view = await h.ui.PolicyIndex({
      params: Promise.resolve({
        subdomain: 'atelier-test-a'
      })
    });
  } else view = h.React.createElement(h.ui.Phase4Case, {
    page,
    theme: candidate
  });
  let html = h.render(view);
  // Keep the original preset fixtures frozen. Check the phone layout explicitly,
  // then compare all remaining content, form structure and theme styles byte for byte.
  if (page === 'cart') {
    const touchTarget = 'grid min-h-11 min-w-11 place-items-center text-slate-500 transition-colors';
    assert.equal(html.split(touchTarget).length - 1, 4); // Increase and decrease for both fixture items.
    html = html.replaceAll(touchTarget, 'p-2.5 text-slate-500 transition-colors');
  }
  if (page === 'checkout') {
    const badges = html.match(/<div class="hidden sm:contents">(<div class="grid gap-2 text-xs font-bold text-slate-600 sm:grid-cols-3">.*?<\/div>)<\/div>/);
    assert.ok(badges);
    const mobileBadges = '<div class="mt-4 sm:hidden">' + badges[1] + '</div>';
    assert.ok(html.includes('</form>' + mobileBadges));
    html = html.replace(badges[0], badges[1]).replace(mobileBadges, '');
    const responsiveClasses = [
      ['mb-3 flex flex-col gap-5 sm:mb-7 sm:flex-row', 'mb-7 flex flex-col gap-5 sm:flex-row'],
      ['inline-flex min-h-11 items-center text-sm font-bold text-slate-500 transition hover:text-[var(--sf-checkout-accent)] sm:mb-4 sm:min-h-0', 'mb-4 inline-flex items-center text-sm font-bold text-slate-500 transition hover:text-[var(--sf-checkout-accent)]'],
      ['sf-kicker hidden sm:block', 'sf-kicker'],
      ['sf-heading mt-1 text-2xl sm:text-4xl', 'sf-heading mt-1 text-3xl sm:text-4xl'],
      ['mt-2 hidden max-w-2xl text-sm font-semibold leading-6 text-slate-500 sm:block', 'mt-2 max-w-2xl text-sm font-semibold leading-6 text-slate-500'],
      ['sf-shell-wide pb-8 pt-1 sm:py-10', 'sf-shell-wide py-8 sm:py-10'],
      ['rounded-2xl border border-slate-200 bg-[var(--sf-checkout-card-background)] p-4 shadow-sm sm:rounded-[2rem] sm:p-8', 'rounded-[2rem] border border-slate-200 bg-[var(--sf-checkout-card-background)] p-6 shadow-sm sm:p-8'],
      ['mb-3 text-xl font-black text-[var(--sf-checkout-text)] sm:mb-6 sm:text-2xl', 'mb-6 text-2xl font-black text-[var(--sf-checkout-text)]'],
      ['sf-btn min-h-11 px-5 py-3 text-sm disabled:opacity-50', 'sf-btn min-h-0 px-5 py-3 text-sm disabled:opacity-50']
    ];
    for (const [current, previous] of responsiveClasses) {
      assert.ok(html.includes(current), current);
      html = html.replace(current, previous);
    }
  }
  if (page === 'dashboard') {
    // The authenticated navigation gains exactly one privacy button. Check it
    // independently and compare all pre-existing markup to the frozen snapshot.
    const controls = html.match(/<button\b(?:(?!<\/button>)[\s\S])*? Privacy requests<\/button>/g);
    assert.equal(controls?.length, 1);
    assert.match(controls[0], /aria-pressed="false"/);
    html = html.replace(controls[0], '');
  }
  if (page === 'otp') {
    assert.ok(html.includes('Verify &amp; review total'));
    // Preserve every other byte of the frozen theme fixtures.
    html = html.replace('Verify &amp; review total', 'Verify &amp; place order');
  }
  assert.equal(crypto.createHash('sha256').update(html).digest('hex'), frozen[preset.id + '/' + page]);
});
test('cart keeps real item/quantity/promo/checkout elements and clearly defers coupon validation', () => {
  const html = render('cart');
  for (const value of ['atelier-cart', 'Order Summary', 'cart-promo-code', 'Increase quantity for Merchant ceramic vessel', 'Remove Merchant ceramic vessel from cart', '/checkout']) assert.ok(html.includes(value), value);
  const controller = fs.readFileSync(path.join(root, 'ecommerce-storefront/src/app/[subdomain]/cart/page.jsx'), 'utf8');
  assert.ok(controller.includes('Coupon saved. It will be validated during checkout.'));
  assert.match(render('cart', {
    scenario: 'empty'
  }), /Your cart is empty/);
});
test('checkout preview renders district-based delivery fields, COD and separate consent', () => {
  const html = render('checkout');
  for (const name of ['fullName', 'email', 'phone', 'address', 'city']) assert.ok(html.includes('name="' + name + '"'), name);
  for (const value of ['Select delivery district', 'Your delivery charge', 'Awaiting delivery charge', 'Cash on Delivery', 'checkout-policy-consent', 'checkout-summary', 'checkout-fields', 'Place Order', 'Optional; unsubscribe anytime.']) assert.ok(html.includes(value), value);
  assert.ok(!html.includes('PLACE DEMO ORDER'));
  assert.ok(!html.includes('CONCEPT PREVIEW'));
  const candidate = theme('atelier-editorial');
  assert.equal(getThemeCssVars(candidate).colorGroups.checkout.buttonBackground, '#202721');
  assert.equal(getThemeCssVars(candidate).colorGroups.checkout.cardBackground, '#ffffff');
  const merchant = normalizeTheme(mergeThemePatch(candidate, {colors:{checkout:{buttonBackground:'#123456'}}}));
  assert.equal(getThemeCssVars(merchant).colorGroups.checkout.buttonBackground, '#123456');
});
test('OTP busy/input/error states keep all original verification restrictions and accessible errors', () => {
  const base = {
    presentationVariant: 'atelier-editorial',
    open: true,
    otp: '123',
    state: 'otp_input',
    onCancel: () => {},
    onSendCode: () => {},
    onVerifyCode: () => {},
    setOtp: () => {},
    sending: false,
    verifying: false
  };
  const html = h.render(h.React.createElement(h.ui.CheckoutOtpModal, {
    ...base,
    error: 'Invalid fixture code'
  }));
  assert.match(html, /maxLength="6"/);
  assert.match(html, /aria-invalid="true"/);
  assert.match(html, /role="alert"/);
  assert.match(html, /data-atelier-dialog="checkout-otp"/);
  const busy = h.render(h.React.createElement(h.ui.CheckoutOtpModal, {
    ...base,
    otp: '123456',
    state: 'placing_order'
  }));
  assert.ok(!busy.includes('id="checkout-modal-otp"'));
  assert.equal((busy.match(/disabled=""/g) || []).length, 3);
});
test('registration keeps locked identity fields, OTP and resend cooldown; recovery and security remain available', () => {
  const html = render('register');
  for (const id of ['account-full-name', 'account-email', 'account-password', 'account-otp']) assert.ok(html.includes('id="' + id + '"'), id);
  assert.ok(html.includes('Resend in 0:45'));
  assert.ok(html.includes('Verify &amp; Sign Up'));
  assert.ok(render('reset').includes('type="email"'));
  assert.ok(render('security').includes('Update Password'));
  assert.ok(render('profile').includes('customer@example.test'));
  assert.ok(render('vendor').includes('Management Portal'));
});
test('order history and tracking retain eligibility boundaries and disclose no order before access verification', () => {
  const history = render('dashboard');
  assert.ok(history.includes('Order History'));
  assert.ok(history.includes('View order'));
  const track = render('track');
  assert.ok(track.includes('Send access code'));
  assert.ok(!track.includes('Synthetic test address'));
  assert.ok(!track.includes('Customer Reviews'));
  assert.ok(!track.includes('Cancel this order?'));
});
test('all four full policy types, merchant text escaping and unknown-type 404 remain intact', async () => {
  const candidate = theme('atelier-editorial');
  candidate.policies = {
    refund: 'Full merchant refund terms <script>not executable</script>',
    shipping: 'Full merchant shipping terms',
    privacy: 'Full merchant privacy terms',
    terms: 'Full merchant terms and conditions'
  };
  h.ui.setFixtureEnvironment({
    theme: candidate,
    tenant: 'atelier-test-a'
  });
  const html = h.render(await h.ui.PolicyIndex({
    params: Promise.resolve({
      subdomain: 'atelier-test-a'
    })
  }));
  for (const key of ['refund', 'shipping', 'privacy', 'terms']) assert.ok(html.includes('id="' + key + '"'), key);
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('policy-contents'));
  await assert.rejects(h.ui.PolicyDetailPage({
    params: Promise.resolve({
      subdomain: 'atelier-test-a',
      type: 'unknown-type'
    })
  }), /NEXT_NOT_FOUND/);
});
test('account decorative assets are local, nonempty and retain exact Figma root dimensions', () => {
  for (const [name, width, height] of [['account-lime.svg', 325, 270], ['account-terracotta.svg', 163, 165]]) {
    const file = path.join(root, 'packages/storefront-renderer/atelier', name);
    assert.ok(fs.statSync(file).size > 0);
    const tag = fs.readFileSync(file, 'utf8').match(/<svg[^>]*>/)[0];
    assert.ok(tag.includes('width="' + width + '"'));
    assert.ok(tag.includes('height="' + height + '"'));
  }
  const css = fs.readFileSync(path.join(root, 'packages/storefront-renderer/atelier/atelier-pages.css'), 'utf8');
  assert.ok(css.includes("url('./account-lime.svg')"));
  assert.ok(css.includes("url('./account-terracotta.svg')"));
  assert.ok(!css.includes('figma.com/api/mcp/asset'));
});
