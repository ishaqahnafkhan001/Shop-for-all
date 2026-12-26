// The input selection is sent back unchanged for checkout and OTP verification.
// Human-readable names and extra charges come only from the server snapshot.
export function requestLine(item) {
    return {
        productId: item._id,
        variantId: item.variantId || item.selectedVariant?._id,
        quantity: item.quantity,
        ...(item.selection ? { selection: item.selection } : {}),
    };
}

// Keep instance numbers and neighboring groups stable when a customer edits
// an earlier look, box or design. Fresh selections always append to the cart.
function replaceGroup(items, groupId, additions) {
    const other = item => item.selection?.groupId !== groupId;
    const first = items.findIndex(item => !other(item));
    if (first < 0) return [...items, ...additions];
    return [...items.slice(0, first), ...additions, ...items.slice(first + 1).filter(other)];
}

export function prepareSelection(items, lines, revision) {
    const groupId = lines?.[0]?.selection?.groupId;
    if (!groupId || !Array.isArray(lines) || lines.some(line => line.selection?.groupId !== groupId)) {
        throw new Error('Choose the items for a single selection.');
    }
    const additions = lines.map(({product, variantId, quantity, selection, previews}, index) => {
        const variant = product?.variants?.find(v => String(v._id) === String(variantId));
        if (!variant || !Number.isSafeInteger(quantity) || quantity < 1) {
            throw new Error('Select an available option for ' + (product?.title || selection.role) + '.');
        }
        return {
            _id: product._id, title: product.title, slug: product.slug, category: product.category,
            collections: product.collections, pricing: product.pricing, selectedVariant: variant,
            variantId: variant._id, stock: variant.stock ?? variant.inventory?.stock,
            imageUrl: variant.image || product.imageUrl || product.coverMediaId || product.images?.[0] || '',
            quantity, selection, selectionRevision: revision,
            cartItemId: [product._id, variant._id, groupId, index].join(':'),
            ...(selection.kind === 'forma' ? { previews } : {}),
        };
    });
    return replaceGroup(items, groupId, additions);
}

export async function checkSelection(api, subdomain, rows, signal) {
    let estimates;
    try {
        const result = await api.post('/storefront/' + subdomain + '/selections/check',
            { items: rows.map(requestLine) }, { signal, timeout: 15000 });
        estimates = result.data?.data;
    } catch (cause) {
        const { index, error, code } = cause.response?.data || {};
        const title = rows[index]?.title;
        const message = (title ? title + ' — ' : '') + (error || 'Could not check your selections. Try again.');
        throw Object.assign(new Error(message), {index,code});
    }
    if (!Array.isArray(estimates) || estimates.length !== rows.length) {
        throw new Error('Could not verify every item. Try again.');
    }
    return rows.map((item, i) => {
        const line = estimates[i];
        if (!line || line.productId !== item._id || line.variantId !== requestLine(item).variantId ||
            line.quantity !== item.quantity || !Number.isFinite(line.price) || line.price < 0 ||
            (item.selection && (line.selection?.groupId !== item.selection.groupId ||
                line.selection.kind !== item.selection.kind || line.selection.role !== item.selection.role))) {
            throw new Error('Could not verify ' + item.title + '. Try again.');
        }
        return {
            ...item, cartPrice: line.price, finalPrice: line.price,
            ...(item.selection ? { selectionInfo: line.selection } : {}),
        };
    });
}

// A stale *other* group must not prevent correcting the one being edited.
// Validate that edit atomically on its own. Preserve untouched rows and their
// private data until fully revalidated together before checkout.
export async function validateEdit(api, subdomain, items, lines, revision) {
    const proposed = prepareSelection(items, lines, revision);
    const group = lines[0].selection.groupId;
    const editing = items.some(item => item.selection?.groupId === group);
    try {
        return { next: await checkSelection(api, subdomain, proposed) };
    } catch (failure) {
        const affected = proposed[failure.index]?.selection?.groupId;
        if (!editing || !affected || affected === group ||
            !['DESIGN_EXPIRED','PRODUCT_UNAVAILABLE','INSUFFICIENT_STOCK','SELECTION_UNAVAILABLE','BOX_WINDOW'].includes(failure.code)) throw failure;
        const own = await checkSelection(api, subdomain, proposed.filter(item => item.selection?.groupId === group));
        return {
            next: replaceGroup(items, group, own),
            warning: failure.message,
        };
    }
}

export function withoutCartEntry(items, key) {
    const group = items.find(item => item.cartItemId === key)?.selection?.groupId;
    return group
        ? items.filter(item => item.selection?.groupId !== group)
        : items.filter(item => item.cartItemId !== key && (item.selection || item._id !== key));
}
