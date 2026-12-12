# Batch 2A · Database constraints

The migration definition is [001-indexes.json](../../../ecommerce-backend/backend/migrations/001-indexes.json). The empty-replica check independently initializes each model and compares the installed key order, names, uniqueness, sparse/partial conditions, TTL, collation and text configuration with the manifest. There are 417 secondary indexes across 73 original models. The first stricter run identified two identical providerMessageId declarations on CustomerEmailRecipient. Removing the duplicate leaves a single ordinary index. The second run passed 73/73 against MongoDB 7.0.14. All previous fixture exceptions for index errors are gone.

| Model | Root cause | Change and boundary |
|---|---|---|
| Shop | Sparse plus partial and an invalid negative predicate | Nullable absence. Normalize and validate hostname input at the model and assignment paths. Global, case-insensitive unique index on nonempty strings using type and greater-than predicates with English collation strength 2. |
| VendorPlan | Unsupported partial predicate and permissive slug writes | Required canonical enum on new writes. Unique nonempty strings with case-insensitive collation. The explicit seed script preflights aliases and conflicts. No historical invoice rewrite. |
| Job | Ordinary and unique definitions on the same key, broad duplicate fallback | One unique index on shop, queue, name and nonblank business key. A null owner represents the platform. Existing payloads and keys stay intact. No historical requeue. |
| AnalyticsEvent and UpgradeIntent | Ordinary and TTL options conflict | Keep only the TTL definition, expiring at the recorded date. |
| SupportStaffInvitation | Ordinary and TTL options conflict | Preserve the 30-day cleanup delay after expiry. Reject an expired invitation at authorization time even before deletion. |

The [producer inventory](job-and-retention.md) explains queue compatibility, TTL semantics and consumers. Tenant-independent uniqueness and case-folding were checked by a second agent. Another reviewer traced terminal job reuse, scoped duplicates and transactional contention. Registration's mock now exercises a scoped pre-read in the same session. Fixtures await the collections involved before starting their first transaction. The five original registration scenarios ran without weakening their business assertions.

## Startup boundary

API and worker share `config/db.js`. Both disable implicit Mongoose collection and index creation and require a matching live catalog before listening or claiming jobs. Plan synchronization is now an explicit administrative operation. A new deployment needs a verified manifest and a reviewed plan seed before admitting traffic. Runtime request paths no longer create catalog or submission indexes. Only the dedicated migration builds missing declared indexes. The legacy notification index command stops with a pointer to the versioned runner.

A missing required constraint, an active or interrupted migration, changed checksum, or retained legacy global unique key fails the runtime check. This deliberately favors refusing traffic to using an unverified schema. Test HTTP fixtures initialize models explicitly inside the owned database. The database bootstrap test runs the shared connection initializer twice concurrently on restricted live catalog handles, without launching listeners or provider workers. No claim of testing a production startup topology.

See [migration rehearsal](02-MIGRATION-REHEARSAL.md) for recovery limits. Production migration approval remains outstanding.
