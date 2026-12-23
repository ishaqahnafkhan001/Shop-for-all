import assert from 'node:assert/strict';
import test from 'node:test';
import { getBuilderLinkIssues, getBuilderLinkOptions } from '../src/pages/dashboard/StoreBuilder/storeBuilderLinks.js';

test('F13 store destinations include real collection slugs and only visible sections', () => {
    const routes = Object.fromEntries(getBuilderLinkOptions({}, [{ slug: 'launch-picks', title: 'Launch picks' }]));
    assert.equal(routes['/collections/launch-picks'], 'Launch picks');
    assert.equal(routes['/#products'], 'All products');
    assert.equal(routes['/policies/refund'], 'Refund policy');
    assert.equal(Object.fromEntries(getBuilderLinkOptions({ allProducts: { isEnabled: false } }))['/#products'], undefined);
    for (const url of ['/collection', '/products', '/policy/refund']) assert.equal(routes[url], undefined);
    assert.deepEqual(getBuilderLinkIssues({ navigation: Object.entries(routes).map(([url, label]) => ({ label, url })) }), []);
});

test('F13 invalid destinations are attributed to the exact field, including nested links', () => {
    const issues = getBuilderLinkIssues({
        allProducts: { isEnabled: false },
        navigation: [
            { label: 'Menu', url: '#', children: [{ label: 'Latest', url: '/collection' }] },
            { label: 'Broken', url: '/products' },
            { label: 'Catalog', url: '/#products' },
            { label: 'Another shop', url: 'https://example.org/products' },
        ],
        footer: { links: [{ label: 'Refund', url: '/policy/refund' }, { label: 'Catalog', url: '#products' }] },
    });
    assert.deepEqual(issues.map(item => item.path), [
        'navigation.0.children.0.url', 'navigation.1.url', 'navigation.2.url', 'footer.links.0.url', 'footer.links.1.url'
    ]);
    assert.deepEqual(issues.map(item => item.group), ['navigation', 'navigation', 'navigation', 'footer', 'footer']);
});

test('F13 valid links are preserved up to the contract limit for each list', () => {
    const make = count => Array.from({ length: count }, (_, index) => ({ label: String(index), url: '/track' }));
    const theme = { navigation: make(20), footer: { links: make(100) } };
    theme.navigation[0].children = make(20);
    assert.deepEqual(getBuilderLinkIssues(theme), []);
    for (const links of [theme.navigation, theme.navigation[0].children, theme.footer.links]) links.push(...make(1));
    assert.deepEqual(getBuilderLinkIssues(theme).map(item => item.path), ['navigation', 'navigation.0.children', 'footer.links']);
});
