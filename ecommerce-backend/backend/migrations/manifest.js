'use strict';

const { createHash } = require('node:crypto');

const fail = code => Object.assign(new Error(code), { code });
const indexName = ([key, options]) => options.name || Object.entries(key).flat().join('_');
const freeze = value => {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
        Object.values(value).forEach(freeze);
        Object.freeze(value);
    }
    return value;
};

// Keep old definitions and cumulative digests intact. New versions append
// indexes to existing collections, never replacing older requirements.
const releases = [
    ['001-indexes', require('./001-indexes.json'), '12e2784849df3a37570d36015831ee1c5ff33ac401c1e17b2731ac6d6ef9f050'],
    ['002-checkout', require('./002-checkout.json'), '92a76065603b39b820d683c1e70cd2ad4b3163d40f19a47b4127686ff7f9ebd3'],
    ['003-recovery', require('./003-recovery.json'), '65f4fcf710f920f859c2c30f838080de4305b142a7854f92896f91b02ae85e51'],
    ['004-finance', require('./004-finance.json'), 'bd284375be14eaceb266be63ad31bd104eca7f555c484a505ce9ed433ebf63b6'],
    ['005-shipment', require('./005-shipment.json'), '8e4f893f91398c859b8d48e1c82f653670ab4e1a726472b27c3b9914ad72bc33'],
    ['006-identity', require('./006-identity.json'), '1f3c44715927035707b08aa4f3fb999b3a5c6cc1c51abe743f09694de8e1a455'],
    ['007-private-assets', require('./007-private-assets.json'), '441a9563eb6ded63b1806c78c0ea8af506239401ce8eab63150cf8bd78140909'],
    ['008-capacity', require('./008-capacity.json'), '7d9ceaf8b161bd23ed4e936d0a297704a622fae9958fb86b036f3e5c533603e3'],
    ['009-commerce', require('./009-commerce.json'), 'd00213a9ad94b3df7b9fd4ef30592977e4a9bc02ea399418393dda5be123c66e'],
    ['010-checkout-fences', require('./010-checkout-fences.json'), 'a9ffe58a4119115e297d99d32fc44ec29c62c5cecc2d2d8abd2610fad50e3cb1'],
    ['011-store-builder-assets', require('./011-store-builder-assets.json'), '700c02aeaf928d2c744fc76bb407a3ac70acfdfe8d54934363dff144189110e8'],
    ['012-storefront-journeys', require('./012-storefront-journeys.json'), '49394057a1421a110d6b1adcc780dfa137f98f832569a1abcce247dd6f9663df']
];

function compile(entries) {
    const chain = [];
    for (const [version, delta, checksum] of entries) {
        const previous = chain.at(-1);
        if (!version.startsWith(String(chain.length + 1).padStart(3, '0') + '-')) throw fail('MANIFEST_ORDER_INVALID');
        const manifest = { ...previous?.manifest };
        for (const [name, specs] of Object.entries(delta)) {
            if (!Array.isArray(specs) || !specs.length || name.startsWith('_')) throw fail('MANIFEST_INVALID');
            const merged = [...(manifest[name] || []), ...specs];
            if (new Set(merged.map(indexName)).size !== merged.length) throw fail('MANIFEST_DUPLICATE_INDEX');
            manifest[name] = merged;
        }
        const digest = createHash('sha256').update(JSON.stringify(manifest)).digest('hex');
        if (digest !== checksum) throw fail('MANIFEST_CHANGED');
        chain.push({ version, checksum, manifest, parent: previous?.checksum || null,
            indexCount: Object.values(manifest).flat().length });
    }
    return freeze(chain);
}

const chain = compile(releases);
module.exports = { chain, latest: chain.at(-1), compile, indexName, fail };
