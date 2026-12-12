'use strict';

const { discover } = require('../services/finance/historicalDiscovery');

// This command has no database connector, network, credentials or write mode.
// The deterministic demonstration salt is suitable only for these fakes.
function synthetic() {
    const shop_id = 'example';
    const order = (_id, payment) => ({ _id, shop_id, status: 'Delivered', pricing: { total: 10.49 }, payment });
    const link = order_id => ({ order_id, shop_id });
    return {
        orders: [order('a', { method: 'COD', status: 'Paid', transactionId: 'legacy-old' }),
            order('b', { method: 'CARD', transactionId: 'LEGACY-OLD' }),
            order('c', { method: 'COD', codLiabilityPaisa: 900 }),
            order('d', { method: 'COD', codLiabilityPaisa: 1049 })],
        shipments: [{ ...link('a'), amount_to_collect: 0 }, { ...link('c'), cashCollectionAmount: 0 }],
        balances: [{ ...link('d'), currency: 'BDT', collectedPaisa: 1049, remittedPaisa: 0 }],
        settlements: [{ ...link('absent'), kind: 'remittance', amountPaisa: 1049, reference: 'synthetic' }],
        refundFacts: [{ ...link('c'), return_id: 'prior', snapshot: { refund: { amount: 11 } } }],
        returns: [{ ...link('c'), _id: 'prior', refund: { status: 'Refunded', amount: 3 } }]
    };
}
if (require.main === module) {
    if (process.argv.length !== 3 || process.argv[2] !== '--synthetic') throw Error('Only --synthetic is supported.');
    process.stdout.write(JSON.stringify({ fixture: 'synthetic', ...discover(synthetic(), Buffer.alloc(32, 9)) }, null, 2) + '\n');
}
module.exports = { synthetic };
