# Shop for All · Upgrade plan for the existing `test` database

**21 December 2026 · Asia/Dhaka · Planning only. Do not apply yet.** Atlas, application data and `.env` remain unchanged. Production and staging remain blocked.

## Earlier inspection on 21 December

The figures and CSV below describe the comparison with release 010. Release `011-store-builder-assets` adds a non-unique `{ shop_id: 1, _id: -1 }` index on `storebuilderassets`. The [current target](../remediation/batch-08/10-MIGRATION-AND-CUTOVER-RUNBOOK.md), `012-storefront-journeys`, also adds an order delivery index and two `chapterpages` indexes. The earlier comparison did not check these requirements. Refresh the inventory before estimating the remaining work. Review page expiry before enabling TTL deletion and stop if any published sample has an expiry date.

The local API authenticated successfully. Its [schema check](../../ecommerce-backend/backend/migrations/schema.js) stopped before opening port 4000 because `_schemaMigrations` had no verified receipt for `010-checkout-fences`. The index catalog also differs from the application requirements. Inserting a receipt or disabling the check would leave checkout, identity and financial operations without required protections against duplicate writes.

The read-only comparison used the [cumulative manifest](../../ecommerce-backend/backend/migrations/manifest.js) and [index comparison rules](../../ecommerce-backend/backend/migrations/catalog.js) at `c722f5b`. It read migration metadata and index definitions only. No known release record or schema-writer lease was observed. The observations were taken during a live system check, so refresh them before any change.

| Catalog result | Observation |
| --- | --- |
| Required | 448 secondary indexes across 80 collections |
| Matching | 167 |
| Missing | 280 across 66 collections, including 58 unique and 7 expiry indexes |
| Incompatible | 1 required analytics index has different options |
| Additional | 1 unexpected OTP expiry index outside the 448 |

The [CSV inventory](test-database-index-inventory.csv) contains one row per required index and a separate row for the extra expiry index. Filter by `status` or `collection`. A blank expiry field means no time-to-live (TTL) setting was recorded. Zero means eligibility at the date in the indexed field. The inventory excludes ordinary extra indexes and MongoDB's default `_id` indexes. It contains no credentials or customer records.

**Use the cumulative target.** Of the 280 missing definitions, 249 come from release 001 and 31 from later releases. All five required `checkoutattempts` indexes are absent, as are the unique order idempotency index and the unique plan-and-slot index. Installing just the last release's additional index would leave most of the gap.

## Decisions before any write

| Decision | Required evidence and proposed treatment |
| --- | --- |
| Analytics retention | `analyticsevents.expiresAt_1` exists as an ordinary index. The target requires `expireAfterSeconds: 0`. Count malformed, missing, already expired and soon-to-expire dates before any conversion. Retention owners must settle deletion and preservation requirements. An approved database operator can rehearse conversion of that exact index on a compatible restored copy. [MongoDB TTL guidance](https://www.mongodb.com/docs/manual/core/index-ttl/) explains conversion and the risk of a large backlog of eligible documents. |
| OTP expiry | `otps.expiresAt_1` already matches. An extra `createdAt_1` TTL index can make a record eligible for deletion five minutes after creation. Check all OTP writers and expiration enforcement, including pending verifications. Compare both expiry times and test short, long, expired and consumed codes. If the application owner confirms the extra rule is obsolete, separately approve retiring only `createdAt_1`. Keep `expiresAt_1`. |
| Seven new expiry indexes | Six require zero seconds on `expiresAt` for `aicampaigndrafts`, `aicontenthistories`, `aigenerationrequests`, `planquotareservations`, `superadmininvitations` and `upgradeintents`. The seventh uses 2,592,000 seconds on `supportstaffinvitations.expiresAt`. Stop on invalid values or documents eligible now or within the runner's 120-second window. Preserve intentionally absent expiry on unsettled AI requests. Recheck before activation. |
| Uniqueness and ownership | The database lacks 58 unique index definitions. The number of duplicate records is unknown. Check each key with its exact field order, collation, sparse rules and partial filter. Review identity links, tenant boundaries, job keys, financial references, order replays and plan coverage. Resolve duplicate groups individually with the relevant owner. Never infer account merges or delete conflicting orders. See [unique index behavior](https://www.mongodb.com/docs/manual/core/index-unique/) and the [identity checks](../../ecommerce-backend/backend/migrations/identityReview.js). |

The [migration runner](../../ecommerce-backend/backend/scripts/migrate-schema.js) creates missing indexes. It cannot convert the analytics index or remove the extra OTP index. Its normal migration identity must not receive general index modification or deletion permissions. The two exceptions require their own reviewed changes. Approval to inspect does not authorize them.

## Operator sequence

Perform these steps only after separate authorization. Use the same database name on an isolated restored cluster for rehearsal. Verify the cluster identity independently every time because both targets can be named `test`.

1. **Prepare a recovery point.** Record the exact application revision and lockfiles, server version, topology, capacity, existing index definitions, retention policies and current database time. Confirm support for primary reads, transactions, snapshot reads and required index builds. Agree on a maintenance window and recovery limits. Capture a consistent [Atlas backup](https://www.mongodb.com/docs/atlas/backup-restore-cluster/) and prove it can be restored independently. Control access and TTL deletion on the restored copy. Keep workers, messaging, payments and other external effects disabled.
2. **Run the official inspection on the restored copy.** Use a dedicated read-only inspector, then a separate restricted migration identity for any authorized apply. The [privilege checks](../../ecommerce-backend/backend/migrations/privileges.js) still apply to both. The CLI does not load the application's `.env`. Supply `SFA_MIGRATION_DATABASE=test` and a target-specific `SFA_MIGRATION_URI` with explicit `/test` through the approved process secret mechanism. Never paste credentials into a command, chat or report.
3. **Resolve blockers on the copy first.** The CLI checks identity relationships before catalog inspection. An identity failure may prevent the other checks from running. Review counts for duplicates, malformed records, retention, legacy constraints and plan coverage. Resolve the two index exceptions above only after approval. Rerun inspection until `blocked` and `retained` are empty and all remaining missing indexes are expected. A successful dry run can still report missing indexes and does not verify a receipt.
4. **Rehearse the cumulative migration.** Only after review, use the guarded apply command on the restored copy. Record duration, disk use, replication lag, receipt state and TTL impact. Run the acceptance checks below and prove recovery. Use observed timings to size the maintenance window. The current inventory cannot predict completion time.
5. **Schedule the existing database separately.** Obtain approval for the exact change list, backup, compatible application revision and recovery procedure. Stop nodemon, other API instances, workers, scheduled jobs, plan sync, legacy writers and automatic restarts. Drain active writes and reconcile pending checkouts, stock, COD obligations and uncertain handoffs. Capture the final recovery point. Repeat the inspection and compare with the rehearsal. Stop on any unexplained drift. The migration lease only coordinates migrators.
6. **Apply and verify.** Repeat only the approved corrections, inspection and cumulative apply on the confirmed target. Keep writers paused through acceptance. Never manually insert a receipt, edit a checksum, force a lease expiry or run blanket index synchronization.

### Command reference for a future approved session

Run from `ecommerce-backend/backend`. First verify the local manifest without a database connection.

```powershell
node -e "const {latest}=require('./migrations/manifest'); console.log(latest.version,latest.indexCount,latest.checksum)"
```

Expected release `012-storefront-journeys`, count `452`, cumulative SHA-256 `49394057a1421a110d6b1adcc780dfa137f98f832569a1abcce247dd6f9663df`. Stop if the approved source or digest differs.

With the inspector identity, use the following read-only command. It examines application data, so this is a future step beyond the catalog comparison.

```powershell
node scripts/migrate-schema.js --dry-run
```

**Write operation, currently on hold.** The separately approved migrator would use `node scripts/migrate-schema.js --apply 012-storefront-journeys test`. Even a failed apply can write a lease, a review record or some indexes. Do not use it as a diagnostic.

## Acceptance and recovery

- Require a fresh inspector dry run with zero missing, blocked and retained entries. Reconcile the 81 collections and 452 secondary definitions, verify the receipt is bound to `test` with the correct version, digest, parent and count, and confirm that no schema-writer lease remains. Require the [plan coverage check](../../ecommerce-backend/backend/migrations/checkoutFenceCoverage.js) to pass.
- On the isolated copy, exercise tenant separation, OTP expiry, concurrent checkout replay, stock and coupon rollback, plan edits and recovery of uncertain orders. Compare financial totals and inventory with the pre-change snapshot. A successful health check alone does not establish business correctness.
- After verification, start only the compatible development API with `npx nodemon`. Require the schema verification log and HTTP 200 from `/api/live`, `/api/ready` and `/api/health` on local port 4000. Re-enable other writers only after their separate role and readiness checks. The [loopback development exceptions](development-database-startup.md) for the API and worker do not apply to migrations or production.
- On interruption, preserve logs, catalog state and receipts. Keep writers paused. Check for a live lease and later releases. Only an observed `building` or `review` receipt with no later installed release qualifies for the [resume procedure](../remediation/batch-08/10-MIGRATION-AND-CUTOVER-RUNBOOK.md). No such receipt was observed in this inventory. An uncertain outcome requires verification before retrying.
- If checks fail or the window is exceeded, stop. Index creation and TTL deletions cannot be rolled back by reverting code. Restore the verified recovery point to an isolated target, compare records and reconcile subsequent work before an approved switch. A restore to the original unverified schema also requires a compatible application version. Preserve the failed target for investigation.

**The next decision is whether to authorize a protected backup, restore rehearsal and read-only inspection of the copy.** Keep the existing database unchanged while the rehearsal and conflict review are pending.
