# Root causes and overlapping work

Each finding has one primary owner below. The ledger groups the 153 IDs into 25 more specific changes within or across these streams. Shared contracts cross workstreams. Dependencies belong to the target design, so a short-term denial can be delivered before its underlying migration. The ledger holds the specific mechanism, scope, dependency and regression checks for each item.

## T · Tenant isolation and ownership (12)

Bind membership, shop and every related object before write or projection. Legacy mismatches and unowned media need a tenant-by-tenant quarantine report.

**Regression exposure** includes cross-shop reads, ownership changes, new 404s and stale references.

CO-01, CO-26, CO-29, CO-32, CO-43, EA-01, EA-10, EA-11, EA-12, EA-24, PL-11, PL-33

## A · Authorization and identity (21)

Resolve the actor, lifecycle of proof, current grants and revocation on every adapter. Version sessions and reconcile credential links. Invalidate legacy tokens with a recovery path.

**Regression exposure** includes lockouts, forgotten revocation, mixed scopes and personal data leakage.

CO-02, CO-03, CO-31, CO-36, EA-02, EA-03, EA-04, EA-05, EA-06, EA-07, EA-09, EA-20, EA-23, EA-25, EA-29, EA-37, EA-38, PL-10, PL-23, PL-24, PL-30

## C · Commerce and checkout (19)

Normalize cart intent, stable identity, pricing inputs and replay in a single transaction service. Retain earlier receipts and quotes read-only. Add versioned quote hashes, line IDs and bounded redemption keys.

**Regression exposure** includes wrong totals, double reservations, inconsistent variants and replay of another intent.

CO-04, CO-06, CO-07, CO-08, CO-09, CO-21, CO-22, CO-23, CO-28, CO-30, CO-38, CO-39, CO-44, CO-46, FE-01, FE-02, FE-03, FE-23, FE-24

## M · Financial precision and settlement (8)

Record explicit liabilities, verified collections, allocations and append-only corrections in currency minor units. Version money snapshots and event keys. Reconcile delivery, collection, refund and reporting totals before cutover.

**Regression exposure** includes rounding drift, false settlement, overstated revenue and excess refund.

CO-05, CO-18, CO-20, CO-37, CO-45, CO-47, CO-49, PL-32

## L · Order, inventory and return lifecycle (14)

Make transition preconditions and quantity reservations atomic, with compensating records. Backfill reviewed line identities and stock dispositions only after matching orders, returns and movement history.

**Regression exposure** includes reshipment, lost stock, refund dead ends and double restocking.

CO-10, CO-11, CO-12, CO-13, CO-15, CO-16, CO-17, CO-24, CO-25, CO-27, EA-22, EA-36, FE-12, FE-13

## S · Subscription and entitlement management (18)

Use one effective entitlement version, independent restrictions and quota reservations scoped to the write. Reconcile plans, invoice snapshots, deadlines, restrictions, resource choices and reservations.

**Regression exposure** includes interrupted renewals, allowance overruns, lost recovery access or accidental reinstatement.

CO-19, EA-16, PL-01, PL-02, PL-03, PL-04, PL-05, PL-06, PL-07, PL-08, PL-09, PL-12, PL-13, PL-14, PL-15, PL-16, PL-17, PL-18

## W · Worker durability and external integrations (16)

Persist per-tenant intent, deduplication and claims. Bound retries and recover unknown outcomes. Inventory unresolved effects, key collisions, abandoned jobs and secret versions before replay or rotation.

**Regression exposure** includes duplicate provider charges or messages, dropped work, starvation and stale dispatch.

CO-14, CO-33, CO-34, CO-35, CO-41, CO-42, EA-30, PL-19, PL-20, PL-21, PL-25, PL-26, PL-27, PL-28, PL-29, PL-31

## F · Frontend and publishing synchronization (30)

Version client state, surface errors and coordinate draft, public and cache versions. Keep older editor payloads readable, inventory public and draft versions, assets and stale cache keys.

**Regression exposure** includes overwritten edits, inconsistent public pages, lost browser state and false confirmations.

CO-40, EA-17, EA-34, FE-04, FE-05, FE-06, FE-07, FE-08, FE-09, FE-10, FE-11, FE-14, FE-15, FE-16, FE-17, FE-18, FE-19, FE-20, FE-21, FE-22, FE-25, FE-26, FE-27, FE-28, FE-29, FE-30, FE-31, FE-32, FE-33, PL-22

## D · Database migrations (2)

Make index and data evolution explicit, reversible and independently verified before rollout. Check duplicate keys, partial filters, retention and index parity on empty and migrated replicas.

**Regression exposure** includes broken uniqueness, orphaned links, unintended expiry and write downtime.

EA-13, EA-14

## V · Testing and production operations (13)

Make verification repeatable. Define workload limits, signal integrity and deployment contracts. Inventory effective configuration, retention and replica/service topology. No blanket data rewrite.

**Regression exposure** includes blind failures, accidental egress, missing workers, load amplification and misleading measurements.

CO-48, EA-08, EA-15, EA-18, EA-19, EA-21, EA-26, EA-27, EA-28, EA-31, EA-32, EA-33, EA-35

## Consolidation decisions

| Joint change | Findings that share work | Keep separate acceptance criteria |
|---|---|---|
| Single quote, fingerprint and public receipt | CO-04, CO-20, CO-21, CO-39, CO-44, FE-01 to FE-03, FE-24 | Concurrent contention, stale quote, storage failure and privacy require distinct tests. |
| Tenant-bound promotion editing | CO-01, CO-08, CO-09, CO-28 | Protect ownership first. Business eligibility, category identity and the legacy zero-discount rule still need review. |
| Collection and immutable facts | CO-05, CO-10, CO-13 to CO-18, CO-45, CO-49 | Dispatch authorization, stock return, delivery, collection and refund remain separate decisions. |
| Capability and projection contracts | EA-01, EA-16, EA-24, CO-19, CO-32, CO-43, PL-10, PL-11, PL-30 | A grant for an endpoint cannot authorize every populated field. Recovery access has a narrow allowlist. |
| Entitlement version and atomic quota | PL-01 to PL-09, PL-12 to PL-18, CO-24 | Restriction causes are independent. Preserve renewals, downgrades and existing obligations. |
| Durable effects | CO-14, CO-34, CO-35, CO-41, CO-42, PL-19 to PL-21, PL-25, PL-31 | Provider replay guarantees differ. A global unique key cannot determine the outcome of a remote call. |
| Versioned public snapshot | EA-17, FE-09 to FE-11, FE-25, FE-27 to FE-32, CO-40, PL-22 | Draft identity, publication, asset references and cache invalidation need independent versions. |
| Release verification | EA-13, EA-14, EA-31, EA-32 | Run the empty-schema gate separately. Passing HTTP tests cannot prove that all declared constraints exist. |
