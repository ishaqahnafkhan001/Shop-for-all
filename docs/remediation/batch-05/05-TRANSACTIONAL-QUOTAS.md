# Capacity and transactional usage

The earlier HTTP middleware counted products and leased numbered slots before the resource write. A socket close, normal response or TTL cleanup could erase the only representation of an unresolved mutation. The new [admission service](../../../ecommerce-backend/backend/services/billing/planQuotaReservationService.js) makes that middleware advisory. A resource-changing transaction serializes on the current subscription, shop and catalog definition. The authoritative count comes from persisted tenant resources inside that transaction. The subscription revision is a write fence, never an approximate usage count.

|State|Capacity treatment|
|---|---|
|Committed|Every nondeleted product outside Archived counts, including Draft and scheduled listings. Every active VendorStaff identity counts.|
|Pending|A database transaction owns the write fence until commit or rollback. Competitors retry or receive a conflict. An invitation does not promise a seat.|
|Released or failed|An abort discards the mutation, movement, receipt and capacity write together. No separate settlement callback can release a second slot.|
|Unknown|Retain durable submission/import identity and resolve the original outcome. A timer or client disconnect cannot reverse the database commit.|
|Unlimited|Only the explicit null entitlement omits a finite count ceiling. Ownership, state and capability checks remain mandatory.|

Every ordinary create or duplicate through the product publisher, editor restore, bulk restore, CSV create or update and catalog undo checks the proposed resource state against scoped persisted preimages. CSV previews are advisory and commit revalidates. A change to an existing product checks additions against unique image identities, excluding video covers. Existing excess images may be reduced without deleting historical files. Product media transport and draft staging keep their existing ownership and cleanup procedures. Publishing a draft consumes no second slot.

A pending plan reconciliation blocks capacity growth. Only reconciliation can restore a plan-owned archive. Merchant archives are distinct. Excess listings are hidden while their inventory remains attached. An existing nonzero staff overage denies new seats, without choosing people to remove. A zero-seat plan suspends linked staff and invalidates sessions. Which existing employees to retain on a partially reduced staff limit still needs an explicit decision.

The [nine capacity cases](05A-CAPACITY-TESTS.md) cover competing commits, cross-tenant isolation, import, undo, aborts, stale previews, lost acknowledgement and an actual socket disconnect. The pre-upload check is intentionally conservative for an ordinary multipart create at a full store, even if the later body would request an archive. Mixed CSV files use the exact count. An older client creating a product without a submission key cannot assume safe network replay. New writes no longer create temporary quota rows. Do not infer historical outcomes from any remaining rows or replay older operations automatically. The shared plan-definition write can cause conflicts between concurrent catalog updates on the same tier. Production contention remains unmeasured.
