import { summarizeThemeChanges } from '@scaleup/storefront-theme';

// The builder can inherit banner visibility from the shop's branding.
export function printEditorIssue(theme, effectiveHero) {
    if (theme.presentationVariant !== 'forma' || !effectiveHero?.hidden ||
        !theme.studio?.forma?.records?.some(record => record.customOnly === true)) return null;
    return {
        path: 'hero.hidden', group: 'hero',
        message: 'Turn on “Show main banner” to keep the print editor available for design-only products.'
    };
}

const visibility = section => {
    if (!section) return 'absent';
    if (section.isEnabled === false) return 'hidden';
    const devices = [];
    if (section.desktopSettings?.isVisible !== false) devices.push('desktop');
    if (section.mobileSettings?.isVisible !== false) devices.push('mobile');
    return devices.join(' and ') || 'hidden';
};

const byId = theme => new Map((theme?.homepageSections || []).map(section => [String(section.id || section._id), section]));

export const publicationChanges = (before, after) => {
    const changes = summarizeThemeChanges(before.theme, after.theme);
    const previous = byId(before.theme);
    const next = byId(after.theme);
    for (const id of new Set([...previous.keys(), ...next.keys()])) {
        const oldState = visibility(previous.get(id));
        const newState = visibility(next.get(id));
        if (oldState === newState) continue;
        const section = next.get(id) || previous.get(id);
        const title = section.settings?.title || section.title || section.settings?.visualLabel || section.type;
        changes.push({ area: 'Visibility', message: `“${title}” changes from ${oldState} to ${newState}.`, id });
    }
    const oldDiscount = Number(before.storewideDiscount || 0);
    const newDiscount = Number(after.storewideDiscount || 0);
    if (oldDiscount !== newDiscount) {
        changes.push({ area: 'Storewide discount', message: `${oldDiscount}% to ${newDiscount}%` });
    }
    if (JSON.stringify(before.searchAliases || []) !== JSON.stringify(after.searchAliases || [])) {
        const aliases = values => values?.map(value => `“${value}”`).join(', ') || 'none';
        changes.push({ area: 'Search aliases', message: `${aliases(before.searchAliases)} to ${aliases(after.searchAliases)}` });
    }
    return changes;
};

const warningText = {
    CACHE_INVALIDATION_PENDING: 'Some shoppers may still see the previous version. Check the live store again shortly.',
    DRAFT_PRESERVED: 'A separate draft was kept. Review it before starting a new edit.',
    DRAFT_CLEANUP_PENDING: 'The old draft may still appear. Check its revision before restoring it.',
    REVISION_RETENTION_PENDING: 'Older revisions are waiting for cleanup.'
};

export function publicationWarnings(result) {
    return [...new Set(result?.warnings || [])].map(code => warningText[code] || `Publication warning (${code}).`);
}
