# Historical COD and refund reconciliation

## Local dry run

The only executable mode is `node scripts/discover-cod-history.js --synthetic` from the backend. The command reads built-in synthetic records and prints a manifest. It has no connection string, database client, apply mode, file input or provider adapter. The checked-in [example manifest](cod-history-dry-run.json) contains four synthetic order rows, three orders requiring review, one unmatched remittance and **zero planned writes**. A single record can have multiple reasons.

| Review reason | Synthetic cases | Evidence needed before any separate resolution |
|---|---:|---|
| Missing COD liability | 1 | Original accepted invoice and item, discount, tax and shipping components |
| Unsupported payment method | 1 | Original method and source, without conversion to COD |
| Delivery without verified collection | 2 | Independent proof that the customer paid |
| Zero collection amount on positive shipment | 2 | Actual submitted amount, tracking history and any earlier payment evidence |
| Duplicate settlement reference | 2 | Original source and reference namespace, including other tenant claims |
| Conflicting amount | 1 | Exact accepted paisa and independent collection records |
| Unmatched remittance | 1 | Statement and mapping to the tenant, collection and order |
| Refund inconsistency | 1 | Every immutable refund fact, return, payment record and component |
| Legacy claim of payment | 1 | Verify independently. The status and payment reference alone cannot confirm payment. |
| Missing order for external record | 1 | Investigate the source identifiers and tenant scope |

The review compiler in `services/finance/historicalDiscovery.js` groups by tenant and order. Reference comparison spans tenants within each declared source. Missing settlement source uses the legacy namespace. A zero-amount shipment against an explicitly zero-value COD liability is not flagged solely because of that amount. Outputs contain reason codes and keyed record tokens. The deterministic demo salt is public and must never be reused for customer data.

## Separately controlled restore

No scrubbed restore was approved. **Real historical discovery and reconciliation remain BLOCKED.** The synthetic manifest demonstrates the review rules only. It gives no estimate of the number of affected live orders.

1. Obtain approval for a dated, scrubbed, isolated restore as described in [migration recovery](01-MIGRATION-RECOVERY.md). Keep applications and workers disconnected. Deny outbound transports. Inventory export time, source versions, row counts and checksums.
2. Have the data custodian produce read-only projections of orders, original shipment requests, legacy settlement claims, refund facts and returns. Supply only independently verified, reversal-adjusted ledger balances as balances. Until these can be verified, omit them and treat affected orders as unresolved. Remove customer details, free text, credentials and evidence bytes. Use consistent tokenization for keys and references.
3. Keep the mapping and fresh random manifest salt in separate restricted storage. Before using the in-memory compiler on larger inputs, size the export and review paging and cross-partition duplicate detection. Cross-tenant duplicate checks need a shared source namespace. Reconcile unmatched records in both directions and separately check missing or malformed fields, including unavailable request payloads. A clean manifest cannot establish that a projection is complete.
4. Have two authorized finance reviewers inspect original evidence in a controlled system. Separate delivery, collection, courier charges, remittance and refunds. Investigate conflicts without replaying jobs or editing an order. Preserve all accepted totals, calculation versions and immutable facts. Missing receipts, disputed amounts and unsupported methods remain on hold.
5. Any future repair needs its own approved scope, mapping, dry-run diff, recovery plan, operation identity and independent sign-off. No relabeling, backfill or historical write is implemented by this program.

## Refund controls and remaining limits

Merchants can request, approve and record the physical receipt of a return. The prior refund edit endpoint denies payment recording, and an ordinary status change cannot complete a refund. A rejected return without receipt or payment evidence can close. A received return stays open until the separate finance workflow appends a matching refund fact. A zero-value disposition without verified settlement remains open for review. There is no automatic waiver or payment.

Each new receipt stores immutable item and quantity evidence, including the proposed net merchandise amount. Product values use the accepted net after discounts, with unit shares assigned in received order by largest remainder. Gross order value, shipping and tax are separate caps. Approved and received pending returns reserve capacity. A request still awaiting review is provisional. Changing the reservation or receiving goods advances the order refund revision. Completion checks the receipt, delivery, tenant, accepted quote, collected amount and current revision inside the finance approval transaction.

The cap includes each completed historical return once, even when the original operational row is gone and only an immutable refund fact remains. Missing backing facts on linked rows, inconsistent representations, missing original snapshots and unrelated evidence cannot authorize settlement. The application reads at most 1,001 refund facts and 1,001 relevant return records per order for this check. A set exceeding 1,000 requires review. Completed amounts come from the ledger and refund facts. The legacy order payment status stays unchanged.

## Reproduction and evidence

- `node --test tests/cod-history.test.js` passed 2/2, including no mutation, output privacy, tenant isolation and rejection of apply mode.
- The guarded runner passed 19/19 across `cod-containment.integration.test.js`, `financial-ledger.integration.test.js` and `reporting-shipping.integration.test.js`. Existing success cases now use the same two-person API as production code. They retain assertions on immutable totals, refunds, inventory, caps, dashboard cache and reporting.
- `node scripts/runIsolatedMongo.cjs finance-refund.integration.test.js` passed 10/10 after correcting a stale-proposal test fixture that lacked a proof image. Cases include exact one-paisa allocation across two units, concurrent and repeated approvals, missing collection, excess shipping, tax and merchandise, overlapping reservations, altered physical receipt, surviving historical shipping refunds, a new reservation invalidating a stale proposal and rollback after an injected fact write failure. The approval retry reused the original operation.

These are overlapping local results. Independent acceptance, actual evidence operations, production restore, courier verification and any payment transfer remain outside this test evidence.
