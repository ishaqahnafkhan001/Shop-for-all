# Batch 7 migration and restore rehearsal

**Production BLOCKED.** EA-14 remains pending independent review. This exercise qualifies a narrow synthetic recovery path on a single owned MongoDB replica. Managed backup restoration, application cutover and independent approval remain outstanding.

## Reproduce

From a clean archive of the implementation, use Node 22 and install the locked backend dependencies offline. In `ecommerce-backend/backend`, set `SFA_TEST_MONGOD` to the absolute path of the trusted MongoDB 7 executable. Leave `MONGO_URI_TEST` unset. No database address, credential, archive path or merchant data is required.

```sh
npm ci --offline --no-audit --no-fund
node --test tests/isolated-mongo-guard.test.js
node scripts/runIsolatedMongo.cjs schema-commerce-restore.integration.test.js
```

The [test](../../../ecommerce-backend/backend/tests/integration/schema-commerce-restore.integration.test.js) uses the existing loopback runner and fixture ownership checks. The runner provisions and cleans up a fresh replica for the integration command. The test uses generated names on that same verified client. It stores one synthetic BSON file in the runner's private directory. The archive contains no migration authority or provider data. No worker, outbound job or persistent migration is run.

## What the test checks

| Stage | Expected and observed result |
| --- | --- |
| 008-capacity | A synthetic interrupted receipt exercises the actual historical resume path. The migrator built and verified 440 indexes. The current runtime denied startup. |
| Backup | One snapshot transaction read 14 documents across two shops. The collection set includes orders, checkout attempts including uncertain commitments, inventory logs, financial facts, finance holds and completed jobs. Reads preserve BSON types and deterministic ID order. |
| 009-commerce | A second synthetic interrupted receipt permits historical resume. Inspection found the exact seven missing indexes. A competing migrator was locked out. An injected failure followed the first successful index creation, before the checkpoint advanced. Startup refused the incomplete prior stage. Reinspection found six missing indexes. A new owner finished all 447 without repeating the first build. |
| 010-checkout-fences | The dry run identified only the unique index on `plancheckoutfences` by `planId` and `slot`. After an injected failure following index creation, all 448 indexes were installed but startup still refused the incomplete receipt. Resume verified the catalog with zero new builds. Earlier receipt documents and the commerce snapshot stayed unchanged. A downgrade attempt was rejected. |
| Conflict isolation | Two duplicate plan slots in another generated namespace stopped migration in review before any application DDL. Both records survived. Startup and apply also refused a copied receipt with the wrong database identity in a separate negative fixture. |
| Restore | The empty destination initially failed runtime verification. The migrator independently established its current catalog and receipt. A truncated archive failed SHA-256 verification. Interruption after three collection inserts aborted the restore transaction, leaving all six collections empty. Retry committed all 14 records. A second restore to the populated target was rejected. |
| Postflight | Startup verification and inspection passed. Source, archive and restored records matched byte for byte by SHA-256. The two accepted COD totals remained 8,000 and 10,097 paisa including an explicit zero item and a one-paisa discount. Receipts, inventory changes, delivery facts and collection holds reconciled. Seven duplicate inserts were rejected. Two different plans could use the same slot and one plan could use distinct slots. |

Only the migrator creates verified receipts. The synthetic `building` states model interrupted historical stages in a disposable lab. Never create or alter a migration receipt to recover a deployed system. The failure hooks exercise exceptions after real DDL. They allow normal cleanup of the writer lease. The separate [migration recovery cases](../../../ecommerce-backend/backend/tests/integration/schema-recovery.integration.test.js) exercise lease expiration, takeover and stale finalization.

## Focused evidence

The first isolated archive used `a308d3c` with only the added test. The first attempt expected the delta file's collection order. The migrator walks the cumulative manifest. The corrected check asserts the exact index names in cumulative order and the same sequence after retry. The 009 run then passed 1/1. The 010 follow-up overlaid the new manifest, its delta and the extended test. Its initial assertion expected the current-stage error during 009 interruption. With 010 present, the guard correctly returned `PRIOR_MIGRATION_INCOMPLETE`. The corrected test asserts that code for the historical stage and `SCHEMA_REVIEW_REQUIRED` for the current incomplete stage.

The 010 rerun passed **1/1** and the isolation guards passed **6/6** on Node 22.23.5 and MongoDB 7.0.14. These counts overlap the regression suites. The observed setup and upgrade took 10,355 ms, followed by 13,505 ms including the negative fixtures, fresh catalog, restore and validation. These durations do not measure recovery objectives. The 4,451-byte snapshot in this run had digest `db9fef7fcfe1813b4ff1da27908d3b4de506e67ac3d6034cc10243e8fa72a57a`. Fresh runs use different object IDs. Compare hashes within each run.

| Evidence | SHA-256 |
| --- | --- |
| Cumulative 010 manifest identity | `a9ffe58a4119115e297d99d32fc44ec29c62c5cecc2d2d8abd2610fad50e3cb1` |
| Test source, UTF-8 with LF line endings | `68b8541ccfa6a380d4165deb35258f93786c2d5c8262e85dc78547fa04a3fd4d` |
| Focused integration output, LF normalized | `863cdcb18543f5cb9f7c6cf3cd0f09723499bd2d83e91984225b1e5e5c43f9b0` |
| Guard output, LF normalized | `e50e33f1e6708430fdc656082fe9785f37c308b5d5a72430480472f7783080ce` |

## Integrated rehearsal on 5ee4df1

The final test isolates its duplicate slot probes inside an aborted transaction. It also restores a separate BSON snapshot of an enrolled plan. With only 63 slots present, runtime verification refused startup and the dry run reported inconsistent guards. Inspection left the 63 rows and the destination receipt unchanged. Restoring the final row from that snapshot made all 64 slots and the parent match the original bytes. No guard was inferred from the plan or synthesized by the verifier.

| Item | Measurement |
| --- | --- |
| Commerce snapshot, 14 documents, 4,451 bytes | `2fdb9072fe0514b41125c3ba4772372b2a45fe93e098e701c3d4ebc9970eff26` |
| Plan and 64 slots | `72f5f1c3a3447c4a0155296bc16b9f8353bf513fb11de6bc733e27a75f67d103` |
| Final test source, LF normalized | `f02bf63261b962ae518e000597c78b6bb84c5247f8116b3e1987848407fc503a` |
| Setup and upgrade, then negative checks and restore | 12488 ms and 9629 ms |

The [integrated ledger](verification-results.json) records the passing run in integration2. The plan snapshot is separate from the 14 commerce records. Neither sample includes real commerce data.

## Remaining operational gates

This is a bounded logical snapshot of selected pre-010 commerce documents. It cannot establish recoverability of a full cluster, production write throughput, a busy plan's live fence state, encryption keys, evidence storage, restore permissions or precise recovery times. The test checks the runtime schema verifier directly. Authenticated role verification and actual process startup require their own evidence.

Before release, a database operator must perform an authorized, isolated restore with representative scrubbed history, the approved backup product, receipt identity, keys, grants and compatible application versions. Include actual plan definitions and slots, subscriptions, pending commits, stock reservations, private evidence, unresolved financial obligations and worker leases. Record the recovery point, elapsed time, inventory deltas, evidence accessibility, replication delay, disk headroom, constraint conflicts and reconciliation results. Keep writers and outbound delivery suspended during review.

Follow the [migration recovery runbook](../batch-03/01-MIGRATION-RECOVERY.md) using the candidate's exact release identity. Stop on a mismatched receipt, duplicate plan slot, incomplete history or unexplained money or inventory difference. Preserve all records and the original backup, investigate any interrupted builds, and require explicit clearance before cutover. No downgrade, destructive repair or rollout was attempted.
