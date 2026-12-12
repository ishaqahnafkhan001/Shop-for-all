# Database migration plan

**Design only.** No real database was inspected or changed. Historical repairs, constraint replacement, retention changes, monetary conversion and bulk writes require explicit approval. The P0 patch needs no mass rewrite to start checking new orders. Existing orders with missing evidence will be held. See the separate [order reconciliation plan](historical-order-reconciliation.md).

## Preflight and ownership

Database engineering owns the migration manifest, Ops owns tested backup restoration, Security verifies ownership and access, and Finance signs off on balances. Rehearse on an empty replica, a synthetic legacy set and then an approved isolated restore with scrubbed identifiers. Record cluster version, effective index names, key order, collation, options, duplicate groups, malformed references and affected tenant counts. Never emit credentials, contacts, documents or payment proof. Prevent normal API and worker startup from doing DDL during the operation.

| Constraint | Evidence on a fresh replica | Required design and proof |
|---|---|---|
| Shop custom domain | Code 67, sparse and partial conflict | Canonicalize verified host values. Treat absence as missing. Check normalized duplicates globally before a single supported partial unique string index, without sparse or a negative filter. Test absent, blank, malformed, duplicate and differently cased values. |
| VendorPlan slug | Code 67, invalid partial filter | Canonicalize historical slugs, map aliases without changing invoice snapshots, then enforce unique nonempty slugs under one supported predicate and validator. |
| Job idempotency | Code 86, competing declarations | Inventory null, blank and repeated keys. Introduce a versioned namespace including tenant, operation and external business key, plus an explicit platform namespace. Keep only one partial unique definition per intended key. Test old and new job readers, especially welcome registration. |
| AnalyticsEvent, SupportStaffInvitation, UpgradeIntent | Code 85, ordinary and TTL definitions conflict | Remove redundant declarations in the approved patch, preserving separate expiry semantics. Review already expired records, appeals and holds before enabling deletion. Keep authorization expiry checks in application logic. |
| Account and legacy user links | EA-14 startup can drop `email_1` before replacement | Inventory global Account identity separately from normalized tenant email. Prove replacement uniqueness first, reconcile duplicates, deploy compatible readers and remove old constraints only in a controlled migration. Test simultaneous API and worker startup and interrupted builds. |

A new index name alone cannot resolve incompatible definitions. Where parallel creation is impossible, stage a compatible shadow key or use a scheduled write freeze with a tested compensating procedure. Assert exact `listIndexes` output and functional insert/update races. Verify worker and API binaries do no cleanup or index drops at boot. Do not use blanket index synchronization to clear the gate.

## Monetary precision

The [field inventory](monetary-inventory.md) and [consumer index](monetary-consumers.json) cover schemas, nested snapshots, backend consumers, adapters, workers, storefront, admin and shared code. Mixed payloads, exports, historical rows and external templates still need a controlled data inventory. Treat field name and numeric magnitude as insufficient evidence of units.

| Phase | Contract | Exit test |
|---|---|---|
| Define | Register field, currency, scale, pricing version, sign, null semantics, input format, consumer and historical authority. Separate BDT, paisa, rates, quantities, fees and external money. | Every writer and reader mapped. Approve taxable base, rounding stage, caps, residual tie break, returns and refund allocation. |
| Expand | Add nullable versioned integer siblings, currency and calculation version. Store canonical integer values only when representable exactly. Existing CO-05 paisa fields are already scaled. | Old readers continue to see BDT. New readers require explicit version and unit. Missing differs from zero. |
| Compare | Convert decimal text or exact known source representations using integer intermediates. Write both representations from one approved calculation in a transaction. Continue serving the old read contract first. | Compare every component and final charge. Report sub-paisa, unsafe range, floating residue, inconsistent snapshots and duplicate sources without rounding them. |
| Backfill after approval | Partition by shop and immutable ID cursor. Dry-run counts and sums first. Store batch ID, input hash, expected version, old/new digest, exception and checkpoint. Conditional writes skip changed rows for re-review. | A second pass is idempotent. Restart after interruption. Each batch's unique keys, counts, sums and signed deltas reconcile. |
| Read cutover | Enable version-aware reads per tenant, then new writes. Retain original snapshots and a compatibility reader. Compare dashboard, invoices, receipts, checkout, courier amounts, returns, exports and ledger. | No unexplained deltas by shop, currency, day, order, invoice or provider settlement. Finance approves documented historical discrepancies. |
| Retire | Remove old writers only after all jobs, clients, reconciliations and exports use the approved version. Archive evidence under approved retention. | Restore rehearsal and end of compatibility window. Separate sign-off before any field deletion. |

A legacy quote accepted at whole taka stays at that historical amount even when catalog prices had fractions. Never replay today's catalog, tax or courier rates into history. Record later adjustments as linked facts. For example, BDT 120.35 is 12035 paisa. A stored 12035 paisa remains 12035. A source of 120.355 BDT is an exception pending policy, never an implicit conversion. Compare cash collected, recognized delivery, refunds, remittances and carrier fees as separate reconciliations.

## Other prerequisites and rollback

- Inventory claims for contacts, owner and membership mismatches, unresolved coupon targets, orphaned assets, duplicate order lines and stock movements. Keep ambiguous ownership out of automatic repair.
- Add unique receipt, event and movement keys after deduplication. Stage new subscription restriction fields, reconciliation cursors, lease fences and durable outbox before changing consumers. Reconstruct draft scope and monotonic public revisions without rewriting mixed history.
- Stop a batch on an unexpected count, invariant failure, missing key, growing lag beyond the approved window, duplicate external reference or unreconciled amount. Pause dependent writes and effects. Recover from the last validated checkpoint and use the before-image manifest only where versions still match. Revert reads through the compatibility path. Reconcile effects that occurred after the snapshot before any restore. Never undo a payment by editing a ledger fact.
