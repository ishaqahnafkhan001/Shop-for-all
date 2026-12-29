'use strict';

const { PRODUCT_FIELD_LIMITS: limits } = require('@scaleup/storefront-theme/product-fields');

// Match the published product page's site-name precedence, separators and
// platform suffix. The model only needs the remaining length, never the shop.
function productTitleBudget(shop) {
    if (!shop) return limits.seoTitle;
    const name = [shop.theme?.seo?.siteName, shop.theme?.brand?.storeName,
        shop.theme?.header?.storeName, shop.shopName, shop.subdomain]
        .map(value => String(value || '').replace(/<[^>]*>/g, '').replace(/\s*\|\s*/g, ' | ').replace(/\s+/g, ' ').trim())
        .find(Boolean) || 'Store';
    const site = name.slice(0, 60).replace(/\s*[|-]\s*Scaleup$/i, '').trim();
    return Math.max(0, limits.seoTitle - site.length - ' | '.length - (shop.showPlatformBranding ? ' | Scaleup'.length : 0));
}

// Never split a model name, punctuation-delimited option list, or Bangla
// character cluster to make room for the prefix. If the brand leaves no
// useful room, retain the product title and flag it in the seller notes.
function fitProductTitle(value, budget = limits.seoTitle) {
    const title = String(value || '').replace(/\s*\|\s*/g, ' | ').trim();
    if (title.length <= budget) return title;
    const [core] = title.split(' | ');
    if (core.length <= budget) return core;
    let result = '';
    for (const word of core.split(/\s+/)) {
        const next = result ? result + ' ' + word : word;
        if (next.length > budget) break;
        result = next;
    }
    result = result.replace(/(?:\s+(?:and|or|for|with|in|ও|বা|এবং)|[,|:–—-])+$/iu, '').trim();
    return result.length >= 3 ? result : title.slice(0, limits.seoTitle);
}

// Source notes belong in visualEvidence / confidenceNotes, never public fields.
const sellerLanguage = /\b(?:seller[- ](?:supplied|provided|confirmed)|according to the seller|(?:seller|merchant) (?:facts|data|information|details|lists|states)|(?:the|this) listing (?:offers|lists|shows|states)|listed (?:capacity|construction|options|dimensions)|for easy (?:identification|size comparison)|from the stated choices|(?:are|is) listed|listed(?=[.,]))\b/iu;
const sellerLanguageBn = /বিক্রেতার (?:দেওয়া |সরবরাহ করা )?তথ্য|বিক্রেতা[- ](?:প্রদত্ত|নিশ্চিত)|তালিকায় /u;
const missingImage = /\b(?:no (?:product )?(?:image|photo|picture)|(?:image|photo|picture) (?:was |is )?(?:not|unavailable|missing)|(?:did not|didn['’]t) (?:upload|provide) (?:an? )?(?:image|photo))\b|ছবি (?:দেওয়া |দেওয়া |আপলোড করা |পাওয়া |পাওয়া )?(?:হয়নি|হয়নি|নেই|যায়নি|যায়নি|না থাক)/iu;
const containsEditorNote = value => sellerLanguage.test(value) || sellerLanguageBn.test(value) || missingImage.test(value);

// Parts can overlap, be hidden or have several attachment points. An
// unsupported count needs fresh wording, not a guessed replacement count.
const partCount = /\b(two|three|four|[2-9]|double|dual)[ -]+(?:[\w-]+ ){0,3}(handle|strap|pocket|compartment)s?\b|(দুটি|দুটো|দুই|তিনটি|চারটি|[২-৯2-9])(?:\s*টি)?\s*(?:[\p{L}\p{M}]+ ){0,3}(হাতল|স্ট্র্যাপ|পকেট|খোপ)/giu;
const counts = { two: '2', dual: '2', double: '2', three: '3', four: '4', দুটি: '2', দুটো: '2', দুই: '2', তিনটি: '3', চারটি: '4' };
const parts = { হাতল: 'handle', স্ট্র্যাপ: 'strap', পকেট: 'pocket', খোপ: 'compartment' };
const countClaims = value => Array.from(String(value || '').toLowerCase().matchAll(partCount), match => {
    const count = match[1] || match[3];
    const part = match[2] || match[4];
    return (counts[count] || count.replace(/[২-৯]/u, digit => digit.charCodeAt(0) - 0x09e6)) + ':' + (parts[part] || part);
});

function qualifyPhotoCounts(copy, context, customerFields) {
    const analysis = copy.imageAnalysis;
    const bangla = context.languageHint === 'bn';
    const confirmed = new Set([context.title, context.existingDescription, context.sellerFacts.packageContents,
        ...context.specifications.map(row => row.value + ' ' + row.title)].flatMap(countClaims));
    const unsupported = field => countClaims(field).some(claim => !confirmed.has(claim));
    if (customerFields.some(unsupported) || copy.specifications.some(row => unsupported(row.value + ' ' + row.label))) {
        throw Object.assign(new Error('Remove unverified part counts.'), { code: 'AI_RESPONSE_PHOTO_COUNT' });
    }
    if ([analysis.summary, ...analysis.visibleAttributes, ...copy.sellingPoints.map(point => point.visualEvidence)].some(unsupported)) {
        if (unsupported(analysis.summary)) analysis.summary = '';
        analysis.visibleAttributes = analysis.visibleAttributes.filter(item => !unsupported(item));
        copy.sellingPoints.forEach(point => { if (unsupported(point.visualEvidence)) point.visualEvidence = ''; });
        analysis.uncertainAttributes.unshift(bangla ? 'অংশের সংখ্যা' : 'Number of visible parts');
        analysis.uncertainAttributes = analysis.uncertainAttributes.slice(0, 6);
        copy.confidenceNotes.unshift(bangla ? 'ছবি থেকে অংশের সংখ্যা নিশ্চিত করা যায়নি।' : 'The photo does not establish an exact part count.');
        copy.confidenceNotes = copy.confidenceNotes.slice(0, 5);
    }
    if (analysis.confidence === 'high' && (analysis.uncertainAttributes.length ||
        /illustration|rendering|ইলাস্ট্রেশন/iu.test([analysis.summary, ...copy.confidenceNotes].join(' ')))) {
        analysis.confidence = 'medium';
    }
}

module.exports = { productTitleBudget, fitProductTitle, containsEditorNote, qualifyPhotoCounts };
