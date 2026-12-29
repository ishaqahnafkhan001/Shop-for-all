import money from '@scaleup/storefront-theme/money';

const filled = value => value != null && String(value).trim() !== '';
const invalid = error => ({ finalPrice: null, profit: null, error });

export function productPricing(pricing, variants = []) {
    if (!filled(pricing.sellingPrice)) return invalid('');
    const price = Number(pricing.sellingPrice);
    const cost = Number(pricing.buyingPrice ?? 0);
    const discount = Number(pricing.discount ?? 0);
    if (money.displayPrice(price) === null || money.displayPrice(cost) === null) {
        return invalid('Enter non-negative prices with up to two decimal places.');
    }
    if (price < cost) return invalid('Selling price must cover buying price before discounts.');
    if (!Number.isFinite(discount) || discount < 0 || discount > 100) return invalid('Enter a discount from 0 to 100%.');
    const finalPrice = money.displayPrice(price, discount);
    if (finalPrice === null) return invalid('Adjust the price or discount so the final price is a whole number of paisa.');

    const profit = filled(pricing.buyingPrice) ? (money.parseTaka(finalPrice) - money.parseTaka(cost)) / 100 : null;
    let losses = 0;
    for (const [index, variant] of variants.entries()) {
        const fields = variant.pricing ?? variant;
        const amount = [fields.price, variant.priceOverride, price].find(filled);
        const net = money.displayPrice(Number(amount), discount);
        if (net === null || [fields.costPrice, fields.compareAtPrice].some(v => filled(v) && money.displayPrice(Number(v)) === null)) {
            return { finalPrice, profit, error: `Check variant ${index + 1}. Use non-negative prices and a discount that gives a whole number of paisa.` };
        }
        if (variant.isActive !== false && (!variant.status || variant.status === 'active') &&
            net < (filled(fields.costPrice) ? Number(fields.costPrice) : cost)) losses++;
    }
    return { finalPrice, profit, error: '', losses };
}

export function preventAccidentalSubmit(event) {
    if (event.key === 'Enter' && !event.defaultPrevented && !event.nativeEvent?.isComposing &&
        event.target.tagName === 'INPUT' && ['text', 'number', 'url'].includes(event.target.type)) {
        event.preventDefault();
    }
}
