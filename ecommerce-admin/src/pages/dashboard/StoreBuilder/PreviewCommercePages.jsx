import { useState } from 'react';
import { getStorefrontPresentationVariant } from '@scaleup/storefront-theme';
import { ProductDetailsView } from '@scaleup/storefront-renderer/presentation/ProductDetailsView';
import RelatedProducts from '@scaleup/storefront-renderer/presentation/RelatedProducts';
import ReviewSection from '@scaleup/storefront-renderer/presentation/ReviewSection';
import { CartView } from '@scaleup/storefront-renderer/presentation/CartView';
import { PolicyView } from '@scaleup/storefront-renderer/presentation/PolicyView';
import { CheckoutPageShell, CheckoutDetailsColumn, CheckoutMarketingConsent, CheckoutOrderSummary, CheckoutMobileStickyBar, CheckoutEmptyCartState } from '@scaleup/storefront-renderer/presentation/CheckoutSections';
import { getCartSubtotal, getInitialAttributes, getProductPresentation } from '@scaleup/storefront-renderer/product-data';
import { getDefaultPolicyText, POLICY_LABELS } from '../../../utils/storeBuilderPolicies.js';
import { Link } from '@scaleup/storefront-renderer/presentation/Runtime';

const noop = () => {};
const sampleAddress = { fullName: 'Sample Shopper', email: 'shopper@example.invalid', phone: '00000000000',
    address: 'Test address', city: 'Dhaka', notes: '' };
const sampleDelivery = { districts: ['Dhaka', 'Chattogram'], baseArea: 'Dhaka', insideCharge: 0, outsideCharge: 0 };
const noCoupons = 'Coupon validation is available only in the live shop.';

function PreviewMessage({ title, children }) {
    return <section className="sf-page sf-shell space-y-4 py-12 text-center">
        <h1 className="text-2xl font-black">{title}</h1>
        <p className="text-sm">{children}</p>
        <Link href="/" className="sf-btn sf-btn-primary">Back to storefront</Link>
    </section>;
}

// This adapter supplies example commerce state only. Layout and field markup are
// the exact live views; no API, payment, review submission, or cart persistence.
export function PreviewCommercePage({ page, theme, products, shopName, reviews = [], shopper, selectedProduct }) {
    const product = shopper ? selectedProduct : products[0];
    const [quantity, setQuantity] = useState(1);
    const [selectedAttributes, setSelectedAttributes] = useState(() => getInitialAttributes(product));
    const [marketingEmailOptIn, setMarketingEmailOptIn] = useState(false);
    const [policyAccepted, setPolicyAccepted] = useState(false);
    const [formData, setFormData] = useState(shopper ? sampleAddress : { fullName: '', email: '', phone: '', address: '', city: '', notes: '' });
    const [promoCode, setPromoCode] = useState('');
    const [promotionMessage, setPromotionMessage] = useState(null);
    const presentationVariant = getStorefrontPresentationVariant(theme);
    const policy = shopper ? shopper.route.value : 'refund';
    if (page === 'policy' && Object.hasOwn(POLICY_LABELS, policy)) return <PolicyView presentationVariant={presentationVariant} label={POLICY_LABELS[policy]} content={theme.policies?.[policy] || getDefaultPolicyText(policy, { storeName: shopName })} />;
    if (page === 'policies') return <section className="sf-page sf-shell space-y-4 py-12">
        <h1 className="text-2xl font-black">Store policies</h1>
        {Object.entries(POLICY_LABELS).map(([key, label]) => <Link key={key} href={`/policies/${key}`} className="block underline">{label}</Link>)}
    </section>;
    if (page === 'complete') return <PreviewMessage title="Test checkout complete">No order was created. No payment, message or delivery request was sent.</PreviewMessage>;
    if (shopper && !['checkout', 'cart'].includes(page) && !(page === 'product' && product)) {
        return <PreviewMessage title="Outside this preview">Test links open only loaded products, categories, collections and store policies. External pages and customer accounts stay closed.</PreviewMessage>;
    }
    if (page === 'product') {
        if (!product) return <div className="sf-page sf-shell py-12">Add a product to preview its detail page.</div>;
        const add = buyNow => shopper?.dispatch({ type: 'add', product, quantity, attributes: selectedAttributes, buyNow });
        return <ProductDetailsView presentationVariant={presentationVariant} product={product} {...getProductPresentation(product, selectedAttributes)}
            quantity={quantity} setQuantity={setQuantity} selectedAttributes={selectedAttributes}
            handleVariantSelect={(key, value) => { setQuantity(1); setSelectedAttributes(previous => ({ ...previous, [key]: value })); }}
            handleAddToCart={() => add(false)} handleBuyNow={() => add(true)}
            relatedContent={<RelatedProducts subdomain="preview" products={products.filter(item => item._id !== product._id).slice(0, 5)} presentationVariant={presentationVariant} productCard={{ ...theme.productCard, colors: theme.colors?.productCard }} />}
            reviewContent={<ReviewSection presentationVariant={presentationVariant} subdomain="preview" reviews={reviews.filter(review => String(review.product_id || review.product) === String(product._id))} isLoggedIn={false} />} />;
    }
    const cartItems = shopper ? shopper.cart : products.slice(0, 2).map(item => ({ ...item, quantity: 1, cartItemId: String(item._id) }));
    const subtotal = getCartSubtotal(cartItems);
    const updateQuantity = (id, quantity) => shopper?.dispatch({ type: 'quantity', id, quantity });
    const removeFromCart = id => updateQuantity(id, 0);
    if (page === 'cart') return <CartView presentationVariant={presentationVariant} cartItems={cartItems} subtotal={subtotal} shipping={null}
        total={subtotal} totalSavings={cartItems.reduce((total, item) => total + item.quantity * Math.max(0, Number(item.pricing?.sellingPrice ?? item.sellingPrice ?? 0) - Number(item.finalPrice ?? 0)), 0)}
        getCartImageUrl={item => item.imageUrl || item.images?.[0] || ''} removeFromCart={removeFromCart} updateQuantity={updateQuantity}
        promoCode={promoCode} setPromoCode={shopper ? setPromoCode : noop} handleApplyPromo={() => shopper?.dispatch({ type: 'message', text: noCoupons })} recommendations={[]} recommendationsLoading={false}
        productActions={{}} themedProductCard={theme.productCard} />;
    if (!cartItems.length) return <CheckoutEmptyCartState />;
    const policies = theme.policies || {};
    const visiblePolicies = Object.entries(POLICY_LABELS).filter(([key]) => policies[key]?.trim());
    const deliveryReady = Boolean(shopper && formData.city && subtotal != null);
    const delivery = shopper ? { settings: sampleDelivery, quote: deliveryReady ? { zone: 'Test delivery', originalCharge: 0 } : null } : null;
    // The preview iframe forbids form submission. A local button validates
    // sample fields and completes the simulation without forwarding any values.
    const onTestCheckout = shopper ? event => {
        if (policyAccepted && deliveryReady && event.currentTarget.form.reportValidity()) shopper.dispatch({ type: 'complete' });
    } : undefined;
    const totalAmount = deliveryReady ? subtotal : null;
    const details = <CheckoutDetailsColumn presentationVariant={presentationVariant} formData={formData} delivery={delivery}
        onInputChange={shopper ? event => setFormData({ ...formData, [event.target.name]: event.target.value }) : noop} />;
    const consent = <CheckoutMarketingConsent checked={marketingEmailOptIn} onChange={setMarketingEmailOptIn} />;
    return <CheckoutPageShell presentationVariant={presentationVariant} cartItems={cartItems} checkoutBranding={theme.checkoutBranding} onSubmit={event => event.preventDefault()}
        mobileStickyBar={<CheckoutMobileStickyBar loading={false} phoneVerified={false} policyAccepted={policyAccepted} deliveryReady={deliveryReady} totalAmount={totalAmount} onTestCheckout={onTestCheckout} />}>
        {shopper && !shopper.compact && <p className="rounded-xl bg-indigo-50 p-4 text-sm font-semibold text-indigo-950 lg:col-span-2">Sample checkout with free test delivery. Use fictional details only. Nothing will be submitted.</p>}
        {shopper ? <div className="min-w-0 space-y-5">{details}{consent}</div> : <>{details}{consent}</>}
        <CheckoutOrderSummary presentationVariant={presentationVariant} cartItems={cartItems} checkoutBranding={theme.checkoutBranding} finalShippingCost={deliveryReady ? 0 : null} loading={false}
            onApplyPromotion={shopper ? () => setPromotionMessage({ type: 'info', text: noCoupons }) : noop} policies={policies} policyAccepted={policyAccepted} deliveryReady={deliveryReady} productsDetails={Object.fromEntries(products.map(item => [item._id, item]))}
            promotionCode={promoCode} promotionDiscount={0} promotionMessage={promotionMessage} phoneVerified={false} removeFromCart={removeFromCart}
            setPolicyAccepted={setPolicyAccepted} setPromotionCode={shopper ? setPromoCode : noop} subtotal={subtotal} totalAmount={totalAmount} updateQuantity={updateQuantity} visiblePolicies={visiblePolicies} onTestCheckout={onTestCheckout} />
    </CheckoutPageShell>;
}
