import { loadBuilderTheme, safeParseSnapshot, stableStringify } from './storeBuilderThemeUtils.js';

export function draftChoices(server, local, publishedSnapshot, revision) {
    const published = safeParseSnapshot(publishedSnapshot);
    const choices = [];
    const add = (source, data, version, time) => {
        if (!data?.theme || typeof data.theme !== 'object') return;
        const document = {
            theme: loadBuilderTheme(data.theme),
            searchAliases: data.searchAliases || published.searchAliases,
            customDomain: published.customDomain,
            storewideDiscount: Number(data.storewideDiscount ?? published.storewideDiscount)
        };
        const snapshot = stableStringify(document);
        const stale = Number(version) !== revision;
        if (snapshot === publishedSnapshot && !(stale && source === 'server')) return;
        if (choices.some(choice => choice.snapshot === snapshot)) return;
        choices.push({ source, snapshot, document, version, stale, time });
    };
    add('server', server, server?.basedOnRevision, server?.updatedAt);
    add('local', safeParseSnapshot(local?.snapshot), local?.basedOnRevision, local?.savedAt);
    return choices.length ? { choices, published, server, localSnapshot: local?.snapshot } : null;
}
