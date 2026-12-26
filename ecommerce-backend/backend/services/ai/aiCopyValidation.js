// This is a coarse script check, not a quality or translation score. Allow
// loanwords. A preserved product name alone cannot prove the requested language.
function matchesCopyScript(text, language, title = '') {
    if (!language || language === 'auto') return true;
    const copy = String(text || '').normalize('NFC').toLowerCase();
    const name = String(title || '').normalize('NFC').toLowerCase().trim();
    const prose = name ? copy.replaceAll(name, ' ') : copy;
    const bengali = /[\p{Letter}&&\p{Script=Bengali}]/v.test(prose);
    const latin = /\p{Script=Latin}/u.test(prose);
    if (language === 'mixed') return latin && bengali;
    return language === 'bn' ? bengali : latin;
}

// Only bounded phrases with a distinct promotional meaning. A material,
// product name or percentage on its own need not be a commercial promise.
const UNSUPPORTED_OFFER = /(?:\b(?:free|complimentary)\s+(?:shipping|delivery|returns?)\b|\bsave\s+\d+(?:\.\d+)?\s*%|[0-9০-৯]+(?:\.[0-9০-৯]+)?\s*%\s*(?:off\b|ছাড়|অফ|ডিসকাউন্ট)|(?:ফ্রি|বিনামূল্যে)\s*(?:ডেলিভারি|শিপিং)|(?:ডেলিভারি|শিপিং)\s*ফ্রি|\b(?:cash on delivery|limited stock|money.back guarantee)\b|ক্যাশ\s*অন\s*ডেলিভারি|সীমিত\s*স্টক)/iu;
const containsUnsupportedOffer = value => UNSUPPORTED_OFFER.test(String(value || '').normalize('NFKC').replace(/[\u200b-\u200d\ufeff]/g, ''));

module.exports = { matchesCopyScript, containsUnsupportedOffer };
