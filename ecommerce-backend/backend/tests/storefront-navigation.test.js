'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { loadBuilder } = require('./helpers/atelier-builder.cjs');

test('F13 catalog visibility and all custom links survive both storefront presentations', async () => {
    const { ui, React, render } = await loadBuilder();
    const availableProducts = [{ _id: 'bag', title: 'Canvas bag', pricing: { sellingPrice: 600 }, totalStock: 5 }];
    for (const presentationVariant of [undefined, 'atelier-editorial']) {
        const preview = isEnabled => render(React.createElement(ui.StorefrontPreviewContent, {
            availableProducts,
            theme: {
                presentationVariant,
                allProducts: { isEnabled },
                mobile: { showBottomNavigation: true },
                navigation: [{ label: 'Browse collection', url: '/products' }],
                footer: { links: [
                    ...Array.from({ length: 7 }, (_, index) => ({ label: 'Custom help ' + (index + 1), url: '/track' })),
                    { label: 'Returns', url: '/policy/refund' },
                    { label: 'Browse all', url: '#products' },
                ] },
                homepageSections: [{ id: 'featured', type: 'FeaturedProducts', title: 'Staff picks', settings: { productIds: ['bag'] }, isEnabled: true }],
            },
        }));
        const hidden = preview(false);
        assert.ok(hidden.includes('Staff picks'));
        assert.ok(hidden.includes('Custom help 7'));
        assert.ok(hidden.includes('href="/policies/refund"'));
        assert.ok(!hidden.includes('href="/policy/refund"'));
        assert.ok(!/href="(?:\/?#products|\/products)"|id="products"/.test(hidden));
        const visible = preview(true);
        assert.ok(visible.includes('id="products"'));
        assert.ok(visible.includes('href="/#products"'));
        assert.ok(visible.includes('href="#products"'));
        assert.ok(visible.includes('Custom help 7'));
        assert.ok(!visible.includes('href="/products"'));
    }
});
