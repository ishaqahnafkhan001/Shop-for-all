'use strict';

const { Types } = require('mongoose');
const { PUBLIC_PRODUCT_CARD_PROJECT } = require('../publicProductSerializer');
const { getProductSort } = require('./productQueryService');

const statuses = ['confirmed', 'universal', 'incompatible', 'unverified'];
const fitOf = (record, vehicleId) => {
    if (vehicleId && record.excludes?.includes(vehicleId)) return 'incompatible';
    if (record.universal === true) return 'universal';
    if (vehicleId && record.fits?.includes(vehicleId)) return 'confirmed';
    return 'unverified';
};

// Each merchant can map a bounded subset of products. Unknown products form
// the rest of the catalog and must count as unverified, including on later pages.
function pitstopCatalog(settings, filters) {
    const vehicleId = settings.vehicles?.find(v => v.id === filters.vehicleId)?.id || '';
    const fit = statuses.includes(filters.fit) ? filters.fit : '';
    const assembly = typeof filters.assembly === 'string' ? filters.assembly.slice(0, 350) : '';
    const mapped = new Map();
    for (const row of settings.records || []) {
        if (!/^[a-f\d]{24}$/.test(row.productId)) continue;
        mapped.set(row.productId, { assembly: row.assembly || '', status: fitOf(row, vehicleId) });
    }
    const matchAssembly = row => !assembly || row?.assembly === assembly;
    const matchStatus = row => !fit || (row?.status || 'unverified') === fit;
    const matches = row => matchAssembly(row) && matchStatus(row);
    const objectId = id => new Types.ObjectId(id);
    const ids = [...mapped.keys()];

    // Count each dimension with its own filter removed. Search, category,
    // effective price and availability remain constraints on both dimensions.
    function summarize(total, present) {
        const counts = { confirmed: 0, universal: 0, incompatible: 0, unverified: 0 };
        const assemblies = new Map();
        let unknown = total;
        for (const product of present) {
            const row = mapped.get(String(product._id));
            if (!row) continue;
            unknown--;
            if (matchAssembly(row)) counts[row.status]++;
            if (row.assembly && matchStatus(row)) assemblies.set(row.assembly, (assemblies.get(row.assembly) || 0) + 1);
        }
        if (!assembly) counts.unverified += unknown;
        const all = Object.values(counts).reduce((sum, n) => sum + n, 0);
        return {
            total: fit ? counts[fit] : all,
            pitstop: { vehicleId, assembly, fit, all, counts, assemblies: [...assemblies].map(([name, count]) => ({ name, count })) }
        };
    }

    // For ordinary sorts Mongo returns one card page plus the IDs of matched
    // configuration rows only. Never pull the entire product list to count it.
    function pipeline(query, skip, limit) {
        const includeOthers = matches(undefined);
        const exceptions = ids.filter(id => matches(mapped.get(id)) !== includeOthers).map(objectId);
        const condition = includeOthers ? { $nin: exceptions } : { $in: exceptions };
        return [{ $match: query }, { $facet: {
            products: [
                ...(includeOthers && !exceptions.length ? [] : [{ $match: { _id: condition } }]),
                { $sort: getProductSort(filters.sort) }, { $skip: skip }, { $limit: limit },
                { $project: PUBLIC_PRODUCT_CARD_PROJECT }
            ],
            configured: [{ $match: { _id: { $in: ids.map(objectId) } } }, { $project: { _id: 1 } }],
            totals: [{ $count: 'n' }]
        } }];
    }

    function pricedPage(products, skip, limit) {
        return {
            ...summarize(products.length, products),
            products: products.filter(p => matches(mapped.get(String(p._id)))).slice(skip, skip + limit)
        };
    }
    return { pipeline, pricedPage, summarize };
}

module.exports = { pitstopCatalog };
