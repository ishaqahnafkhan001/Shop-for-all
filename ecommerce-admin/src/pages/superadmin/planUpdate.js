export function planUpdate(form, initial, registry) {
    if (!initial || form.slug !== initial.slug || !Number.isSafeInteger(form.version) || form.version !== initial.version) {
        throw new Error('Refresh the current plan before editing it.');
    }
    const changes = { slug: form.slug, expectedVersion: form.version };
    const fields = ['monthlyPrice', 'yearlyPrice', 'storeBuilderAccess'];
    for (const key of fields) {
        if (form[key] !== initial[key]) changes[key] = form[key];
    }
    changes.limits = Object.fromEntries(Object.entries(form.limits)
        .filter(([key, value]) => value !== initial.limits?.[key]));
    changes.features = Object.fromEntries(registry
        .filter(({ key, editableCommercially }) => editableCommercially === true &&
            typeof form.features[key] === 'boolean' && form.features[key] !== initial.features?.[key])
        .map(({ key }) => [key, form.features[key]]));
    // Every accepted save queues reconciliation for all subscribers.
    if (!Object.keys(changes.limits).length && !Object.keys(changes.features).length &&
        !fields.some(key => key in changes)) return null;
    return changes;
}
