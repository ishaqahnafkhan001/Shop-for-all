const optionNames = attributes => attributes.map(attr => String(attr.name).trim().toLowerCase());
const shape = names => JSON.stringify([...names].sort());
const matchesDimensions = (attributes, names) => shape(optionNames(attributes || [])) === shape(names);

// Legacy products can contain unrelated rows. Prefer the most common named
// option set, retaining catalog order when two sets occur equally often.
function establishedDimensions(variants) {
    const groups = new Map();
    for (const variant of variants) {
        const names = optionNames(variant.attributes || []);
        if (!names.length) continue;
        const key = shape(names);
        if (!groups.has(key)) groups.set(key, { names, count: 0 });
        groups.get(key).count++;
    }
    let largest;
    for (const group of groups.values()) if (!largest || group.count > largest.count) largest = group;
    return largest?.names || [];
}

module.exports = { establishedDimensions, matchesDimensions };
