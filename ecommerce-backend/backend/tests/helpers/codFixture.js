// Synthetic records for tests which replace the launch fixture's quoted items.
// Reconciliation is deliberately not a production API.
const pendingCod = codLiabilityPaisa => ({ method: 'COD', status: 'Pending', codLiabilityPaisa });
const collectedCod = amountPaisa => ({
    ...pendingCod(amountPaisa),
    status: 'Paid',
    verifiedCollection: { amountPaisa, reference: 'synthetic-collection', verifiedAt: new Date() }
});
module.exports = { pendingCod, collectedCod };
