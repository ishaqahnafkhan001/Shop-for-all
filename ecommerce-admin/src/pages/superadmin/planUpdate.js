export function planUpdate(form, initial, registry) {
    if (!initial || form.slug !== initial.slug || !Number.isSafeInteger(form.version) || form.version !== initial.version) {
        throw new Error('Refresh the current plan before editing it.');
    }
    const changes = { slug: form.slug, expectedVersion: form.version };
    for (const key of ['monthlyPrice', 'yearlyPrice', 'storeBuilderAccess']) {
        if (form[key] !== initial[key]) changes[key] = form[key];
    }
    changes.limits = Object.fromEntries(Object.entries(form.limits)
        .filter(([key, value]) => value !== initial.limits?.[key]));
    changes.features = Object.fromEntries(registry
        .filter(({ key, editableCommercially }) => editableCommercially === true &&
            typeof form.features[key] === 'boolean' && form.features[key] !== initial.features?.[key])
        .map(({ key }) => [key, form.features[key]]));
    return changes;
}
