# Worker reliability and deployment rehearsal

Production remains blocked. This checkpoint changes the Mongo-backed worker and leaves the deployment, restart policy, real mail delivery and other provider behavior subject to operator qualification.

## Deployment contract

Run the API and worker as separate services from the backend image. Run `npm run worker` in `ecommerce-backend/backend` or use that directory's [worker deployment file](../../../ecommerce-backend/backend/railway.worker.json) with the repository root as build context. Select that file only for the worker service. It starts `node workers/index.js`, probes `/ready` and limits restart attempts on failure to five. A platform operator must configure continuous liveness monitoring, bounded restart backoff, service isolation, private networking and alerts. There is no evidence that a hosting platform has done this.

Both processes require the guarded database release, distinct least-privileged credentials and the same application key history. Apply 008-capacity before rollout. Run deployment preflight for any enabled provider. Disable external dispatch during local rehearsals. Drain old workers before switching job contracts. Do not run overlapping legacy consumers. Never automatically replay old work.

|Probe|What it establishes|
|---|---|
|API GET /api/live|Express can answer.|
|API GET /api/ready and /api/health|After startup verification, a primary database ping succeeds. A disconnect returns HTTP 503. The probe precedes the ordinary client rate limiter.|
|API GET /api/worker-ready|A healthy worker has written a fresh majority-acknowledged heartbeat. Use this as an additional deployment gate. A failure does not disable customer support or recovery routes.|
|Worker GET /live and /ready|The process responds. Readiness additionally requires the local scheduler, fresh heartbeat and a successful database ping. GET probes need no credentials and return only success status.|

Use a dedicated WORKER_HEALTH_PORT or the worker service PORT. The default is 5001. Outside production the worker binds loopback. Pulse every five seconds with a 30-second expiry. A graceful stop revokes only its own latest heartbeat. A forced stop can leave it visible for up to 30 seconds absent clock skew. Monitor each instance independently. Multiple instances share a last-writer fleet signal that may briefly report unavailable during failover. SIGINT or SIGTERM stops admission, allows 15 seconds to drain work and has a 25-second exit watchdog. Review unresolved handoffs after termination.

## Scheduling and fairness

The [supervisor](../../../ecommerce-backend/backend/services/workers/supervisor.js) runs one independent non-overlapping loop per registered queue and per maintenance task. An occupied queue immediately takes its next turn after a five-millisecond yield. Empty queues poll every three seconds by default. For each queue, rotate by tenant identifier and then choose the oldest due work within that tenant. Wrap at the end. Per-process queue rotation restarts on process restart. Database conditions fence competing owners.

|Independent work|Default delay after completion|Bound per invocation|
|---|---:|---|
|Audit outbox|3 seconds idle, drain when busy|One intent with attempt and lock checks|
|Product publication and sale transitions|5 seconds|25 products and 50 sale claims respectively|
|AI receipt recovery|10 seconds|50 operations when accounting v2 is enabled|
|Checkout and shipment recovery|15 seconds|20 claims each. Checkout also has a five-second scan budget.|
|Scheduled downgrade and plan reconciliation|15 seconds|20 subscription candidates per invocation plus bounded rollout and exhausted-lease pages|
|Expired external handoffs and metrics|30 seconds|50 expired claims and time-limited aggregate probes|
|Billing lifecycle|60 seconds|Existing leased lifecycle batch. Configurable interval from 10 seconds to 15 minutes.|
|Retention|60 seconds|100 candidate records|
|Campaign and welcome polling|60 seconds|Two independent lanes, two lookups per lane, ten-second HTTP timeout per lookup|
|Campaign recovery|60 seconds|20 interrupted preparations and 20 pending campaigns|
|Product uploads, drafts, store assets, private evidence|60 seconds|Independent cleanup functions with their own eligibility and reference checks|

The intervals bound scheduling delay between healthy invocations. They do not guarantee per-tenant latency under database saturation. An overdue task makes readiness fail. It never spawns an overlapping operation automatically. Three consecutive thrown failures make a lane unhealthy. Retry delay grows up to 30 seconds. A supervisor must respond to prolonged unavailability.

The [scan cursor](../../../ecommerce-backend/backend/services/workers/fairScan.js) stores the last examined identifier and a fixed end-of-pass identifier under a 120-second renewable-by-takeover lease. New inserts above that end wait for the next pass. An interrupted page is safe to revisit, and a superseded owner cannot replace its successor's cursor. This covers PL-21 retention, CO-35 scheduled publication and global AI receipt work. A retained or orphaned earlier record cannot continually occupy the head of the page. The activity-log minimum is seven days. A missing tenant or invalid retention period preserves the row. Audit history eligibility remains tenant-specific. A failed sale claim cools down five minutes before retry.

## Ownership and recovery

- PL-20 uses the existing tenant, queue, operation name and key uniqueness constraint. A SHA-256 digest binds canonical payload, original requested time and maximum attempts. A changed request returns JOB_INPUT_CONFLICT. Ordinary backoff and subscription revision changes do not alter semantic identity. Transactional duplicate races abort and must retry the enclosing transaction. Historical dead letters remain readable with no new dispatch authority. The worker excludes missing fingerprints and unkeyed jobs. Review these separately with source records and any provider receipts.
- A fresh random lock and claim timestamp fence completion, cancellation, deferral and failure. Claims expire after five minutes. The worker records a durable handoff before provider work without a separate outcome ledger. A crash or unresolved error after this point requires review. Generic retry and lock-release actions exclude these handoffs and the courier queue. The dedicated shipment transaction, immutable intent, evidence requirements and disabled production adapter remain authoritative.
- PL-18 re-evaluates current capability and scope on every job. A changed revision is diagnostic. Current order receipts and new-order notices use the tracking policy. Support, registration and billing enforce their own recipient boundaries. Suppressed scheduled publications, badge work, inventory notices and campaign work update the relevant resource and job in one transaction. A scheduled publication rechecks and fences the current shop, subscription, plan and job. It cannot publish an archived product or a different schedule.
- CO-42 requires a new client operation ID per campaign send. The admin retains the ID for an unacknowledged unchanged submission while the component stays mounted. A unique per-shop index reserves one operation. The fingerprint includes the actor and message terms. Only a complete consented recipient snapshot can be queued, and readiness and the job commit together. A conflicting retry receives HTTP 409. A browser reload can lose the in-memory ID. Review campaign history before starting a new send after a lost response. Recipient preparation still reads the full eligible audience, so large-audience capacity remains unqualified.
- PL-31 limits processing to five eligible recipients per campaign turn. Separate polling lanes isolate slow mail responses. An uncertain submission, lost acknowledgement or abandoned recipient is held for review. A definitive throttling rejection may retry under the original provider identity within its window. A previously submitted welcome cannot be retried automatically. A test-only attestation exercises same-key recovery after confirmed non-acceptance. No provider verifier is installed.

## Operator checks and local evidence

Alert on readiness loss beyond the heartbeat window, missed scheduler deadlines, recurring lane failures, growing oldest-due age, any expired lease, held handoff or unclassified job. Worker logs report queue age and counts every 30 seconds. Investigate platform outbox retry exhaustion, stalled campaign status, billing and checkout review holds separately. Restore only after reconciling the affected operation with its durable resource, supplier acknowledgement and current authorization. Do not clear a lease or change an operation key to force submission.

The [scheduler tests](../../../ecommerce-backend/backend/tests/worker-runtime.test.js) exercised continual work, a blocked provider, an independently throwing lane, timeout readiness and shutdown. The [isolated replica cases](../../../ecommerce-backend/backend/tests/integration/worker-reliability.integration.test.js) exercised actual HTTP probes, a disconnected database, worker-stop heartbeat revocation, competing claims, stale completion, legacy exclusion, payload conflicts, tenant rotation, retention, publication, revision changes and campaign replay. The [shipment suite](../../../ecommerce-backend/backend/tests/integration/shipment-worker.integration.test.js) covers process termination during a synthetic carrier handoff. These checks leave real scheduling capacity, hosting behavior, provider delivery and independent acceptance outstanding. See the [combined run](12-REGRESSION-VERIFICATION.md).

### Focused execution record

These runs overlap the combined regression. Do not add them to the release totals.

- First isolated AI run passed 10 of 22. A malformed JavaScript property name in the initial adapter edit prevented loading. After correction, 21 of 22 passed. The content migration test required the pending 008 manifest. It passed after the additive release was registered.
- The first combined worker selection passed 56 of 57. The shipment test exposed a missing explicit-cancellation hold in the in-progress access policy. Restoring that check preserved the restriction. All six new worker cases passed separately, and the expanded AI attempt and shipment selection passed 15 of 15.
- A focused unit and contract run passed 133 of 136. The registration lookup projection needed to preserve the existing transaction fixture, the welcome test needed separate cases for uncertain delivery and confirmed non-acceptance, and the inventory assertion referenced the prior alert call. The two successive runs passed 135 of 136 and then 136 of 136 with zero skipped.
- The final targeted MongoDB run passed 66 of 66 with zero skipped. The ten isolated file basenames were worker-reliability, ai-accounting, ai-attempt-budget, ai-http, job-retention, registration-welcome, authority-boundaries, shipment-worker, scheduled-sales-launch and product-editor. Use each with the .integration.test.js suffix and the guarded scripts/runIsolatedMongo.cjs runner. The complete batch regression covers later changes to other subsystems.
