# Inventory invariants and catalog obligations

Local implementation evidence for EA-36, CO-12, CO-24, CO-27 and the manual crossing case in CO-34. Independent acceptance is outstanding. No historical balances were changed.

## Which units can be sold

The current checkout commits a negative movement when the order is accepted. It already removes the purchased units from `variant.stock`. Shipping and delivery do not subtract them again. The field therefore measures inventory remaining after accepted orders, before independent reservations. It cannot be used as a gross physical count of units still in a warehouse awaiting dispatch.

For a published, enabled listing and an active variant, **sellable units = stock − inventory.reservedStock**. Every operand must be a nonnegative safe integer. A reservation above the remaining stock, a missing reservation or an ambiguous variant identity stops the mutation for review. The storefront withholds unavailable units. It never exposes the reservation balance. Merchant inventory totals use the remaining count including reservations. The editor and variant matrix use the top-level balance. The nested `inventory.stock` is a compatibility projection updated with the same new value.

No mounted workflow creates an independent time-based reservation. New variants start at zero reserved units. Existing reservations are protected even if no owner or expiry can be reconstructed. Time, checkout retries and payment status do not release them. Any future release process needs a proven operation owner, audited balance and approved migration. The quota and checkout-attempt records have their own lifecycles. Neither is a second product reservation.

## Write boundaries

|Operation|Admission and movement|Replay and visibility|
|---|---|---|
|Guest or authenticated checkout|Check the current shop, product and active variant in one conditional debit. The same array element must still have the observed count, the observed reservation and enough stock for the requested quantity plus that reservation.|The order and its negative movement share the checkout transaction. The movement key includes the order and line position. A later line sees the new balance. Actor-bound checkout receipts govern a lost response.|
|Manual adjustment or absolute count|The current actor needs inventory management permission. An absolute count also needs the observed prior stock. The transaction checks the reservation floor and safe integer aggregate and writes both balances, a movement and the completed operation receipt.|An operation key is mandatory. Shop, actor, product, variant, mode, amount, applicable expected count, reason and note bind the receipt. Key reuse with a different request or an unprovable historical fingerprint is rejected. The editor already supplies a key.|
|Product or variant creation|Stocked openings require inventory management permission. Positive quantities produce a movement from zero. Variant metadata edits cannot submit existing quantities or reservations.|The stock effect belongs to the product and variant identities. The supported publisher uses a durable submission receipt. A legacy product POST without a submission key is a distinct creation request. Do not blindly repeat an unkeyed create after a lost response.|
|Removal, matrix rebuild or bulk undo|An order or purchase-order reference prevents removing the variant. Reserved variants cannot be removed. A permitted removal debits its remaining units. Undo checks variant identities, stock and reservations against the current document as well as its version.|Archival retains the identity. Undo cannot replace a later stock movement or reservation with an older snapshot. The purchase-order module remains unmounted.|
|Cancellation|After the original shipment, finance and accepted-amount checks, match original order movements to the full set of line identities and quantities. Credit each line in the same transaction as cancellation.|The credit key includes order ID and position. Soft-deleted and archived products keep their inventory identities. A missing product or invalid variant leaves the order unresolved. No product is recreated.|
|Return receipt|The accepted delivery and previous receipts cap quantities. Credit only the reported sellable portion. Damaged units require a disposition and stay outside sellable inventory.|The credit key includes return request, product and variant. Receipt state and restock fact share the transaction. A missing inventory identity blocks a positive credit. A documented zero-restock disposition remains available.|
|Low-stock crossing|A manual adjustment that crosses the merchant threshold queues an eligible alert in the same transaction. The committed movement ID distinguishes later crossings of the same threshold.|A replay returns the prior receipt. Queue failure rolls the crossing back. This evidence covers queue admission. Worker delivery and external email qualification are separate gates.|

Cancellation and return credits use a narrow stock update, scoped by tenant, product, variant and prior balance. They leave listing status, deletion, visibility, plan archival and publication schedules untouched. They do not invoke publication hooks.

## CSV contract

- Create accepts `stock` or `totalStock` as the opening count. If both are supplied, they must agree. Positive openings write a separate movement for each product in the same transaction as the products and import receipt. Zero creates no fictitious change.
- Update treats exported `totalStock` as a read-only comparison against current inventory. A stale or edited total fails validation. Omit it to skip the comparison. A nonempty `stock`, `sku`, `description` or `image` update is rejected. URL changes and incompatible publication changes are rejected. Existing managed-image ownership checks remain in force.
- Title, category, tags, pricing, status, alert threshold and SEO fields use the same preparation and application functions during preview and commit. Duplicate product IDs, ambiguous counts, unsafe quantities and malformed row types fail the file. A committed tenant operation may be replayed with the original rows. A different input requires a new operation.

## Local verification and limits

The focused overlay started from `f85ae4d` with inventory changes in an environment-file-free copy. Node 22 and the guarded `scripts/runIsolatedMongo.cjs` launched private MongoDB 7 loopback replicas. Synthetic identities, order proofs and test jobs were used. No live notifications or payment actions ran.

The new `tests/integration/inventory-contract.integration.test.js` suite passed 13/13. Four buyers competed for the last unreserved unit. Exactly one order and one matching debit committed. Forced interleavings allowed a manual debit or variant archival to win after the checkout snapshot. In both cases the checkout left no order movement and its phone proof remained unconsumed. The tombstone cancellation restored the original 20 with three still reserved. The hidden return credited one of two units, leaving 19 and the listing hidden. Repeated adjustments to the same low point queued two distinct events. A lost commit acknowledgment produced one durable effect. Failed movement insertion rolled back the import and its receipt. Concurrent identical CSV submissions created two products and exactly two opening movements.

The first targeted unit run passed 65/74. An unsaved option-repair fixture lacked persisted balances and the temporary checkout omitted frontend and documentation inputs. Validation now checks existing balances before variant replacement and validates new balances before saving. Restoring the missing test inputs left two missing Rolldown dependency failures in the expanded run. With the locked frontend dependencies available all 90 targeted tests passed. The focused replica runs passed 32/32 and 34/34 with overlapping files. Counts across these runs are not additive.

No index or data migration is needed for this stock logic. Existing tenant-scoped movement and operation keys remain in use. Review unknown reservations, missing stock movements, inconsistent historical variant references and old adjustment receipts before cutover. This work does not establish a stock count from historical data, authorize a reservation expiry job, or change concurrent return-request eligibility under CO-16. See the [combined regression report](12-REGRESSION-VERIFICATION.md) for the integrated revision.

## Legacy display check

Review missing variant status and activity fields alongside missing reserve balances. Older cards may assume an enabled variant if these flags are absent. The conditional checkout write requires persisted active flags. An inconsistent legacy item can be shown as available and then refused. No automatic conversion or forced sale is authorized.
