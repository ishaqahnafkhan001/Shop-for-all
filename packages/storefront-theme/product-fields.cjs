'use strict';

const PRODUCT_FIELD_LIMITS = Object.freeze({
    productTitle: 100, description: 3000, slug: 80,
    seoTitle: 70, seoDescription: 170, imageAlt: 160
});

// Keep the same editable ASCII path format for all storefronts. This is a
// spelling suggestion, not a translation. Never rewrite existing product URLs.
const bengali = {
    অ: 'o', আ: 'a', ই: 'i', ঈ: 'i', উ: 'u', ঊ: 'u', ঋ: 'ri', এ: 'e', ঐ: 'oi', ও: 'o', ঔ: 'ou',
    ক: 'k', খ: 'kh', গ: 'g', ঘ: 'gh', ঙ: 'ng', চ: 'ch', ছ: 'chh', জ: 'j', ঝ: 'jh', ঞ: 'n',
    ট: 't', ঠ: 'th', ড: 'd', ঢ: 'dh', ণ: 'n', ত: 't', থ: 'th', দ: 'd', ধ: 'dh', ন: 'n',
    প: 'p', ফ: 'f', ব: 'b', ভ: 'bh', ম: 'm', য: 'j', র: 'r', ল: 'l', শ: 'sh', ষ: 'sh',
    স: 's', হ: 'h', ৎ: 't', 'ড়': 'r', 'ঢ়': 'rh', 'য়': 'y',
    'া': 'a', 'ি': 'i', 'ী': 'i', 'ু': 'u', 'ূ': 'u', 'ৃ': 'ri', 'ে': 'e', 'ৈ': 'oi',
    'ো': 'o', 'ৌ': 'ou', 'ং': 'ng', 'ঃ': 'h', 'ঁ': 'n', '্': ''
};

function productSlug(value = '') {
    return String(value || '').normalize('NFC').toLowerCase()
        .replace(/([a-z0-9])\+(?=$|[^a-z0-9])/g, '$1-plus')
        .replace(/[০-৯]/g, digit => String(digit.charCodeAt(0) - 0x09e6))
        // Keep the initial inherent vowel in words like হলুদ and বয়াম,
        // and pronounce the joined য in ব্যাগ as a y.
        .replace(/(^|[^\u0980-\u09ff])([ক-হ]়?)(?=[ক-হ])/gu, '$1$2o')
        .replace(/্য/g, 'y')
        .replace(/[ডঢয]়|[\u0980-\u09ff]/gu, letter => bengali[letter] ?? '-')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+/, '')
        .slice(0, PRODUCT_FIELD_LIMITS.slug)
        .replace(/-+$/, '');
}

module.exports = { PRODUCT_FIELD_LIMITS, productSlug };
