# Worker recovery rehearsal

**Production remains BLOCKED.** This local exercise contributes evidence for PL-15, PL-19, PL-20, EA-15 and EA-35. A host operator must still demonstrate supervision and recovery on the intended platform. No release or independent approval follows from the run.

## Reproduction

Use a clean archive with the locked dependencies installed offline in `ecommerce-backend/backend`, Node 22 and a trusted MongoDB 7 executable at `SFA_TEST_MONGOD`. From that directory run `node scripts/runWorkerRecovery.cjs`. Allow several minutes for the actual lease intervals. Run on an otherwise quiet machine. Do not supply database endpoints, credentials, command arguments or local environment files.

The [rehearsal](../../../ecommerce-backend/backend/scripts/runWorkerRecovery.cjs) uses the [restricted replica launcher](../../../ecommerce-backend/backend/scripts/runRestrictedMongo.cjs). It checks process identity, replica membership and a run marker before creating a random authenticated fixture. A separate schema role installs the cumulative release. The worker and fixture use scoped data permissions with no financial writes or schema changes. Both worker processes run [the service entry point](../../../ecommerce-backend/backend/workers/index.js) with generated secrets, local-only network guards, mock SMS, disabled AI and no provider credentials. Only the owned child handles can be stopped by the script.

The [test preload](../../../ecommerce-backend/backend/tests/helpers/workerRecoveryGate.cjs) observes startup and failed scheduler lanes. On the first worker it pauses after two real writes. One is the last banner update in an open transaction. The other is a majority-acknowledged support delivery handoff, before the handler starts. The support record has no deliverable ticket or recipient. The replacement runs without these pauses. The integration suite's prohibition on starting a worker remains intact.

## What the exercise requires

| Boundary | Observation required |
| --- | --- |
| Startup | The fleet read used by the API reports no worker. Each child confirms startup and answers HTTP `/live` and `/ready` on its own loopback port with uncached responses. |
| Process loss | A synthetic subscription starts at the banner stage with 33 items. The first 32 changes and cursor commit. The parent forcibly ends the first worker during the next page. Item 33 remains active, and there is no premature completion audit. |
| Heartbeat | The last pulse can remain visible up to 30 seconds after a forced exit. Wait for real expiry and a failed fleet check. The replacement must obtain a fresh heartbeat with a distinct owner. |
| Takeover | The replacement starts while the 90-second plan lease is live. An early claim is denied. The persisted cursor advances only after expiry. Replaying the lost claim with its original time returns no result. |
| Completion | The operation retains its identity and processes exactly 33 banners, preserves a foreign shop's banner, releases the lease and records one completion audit. No further claim succeeds. |
| Handoff | The test ages only the synthetic job lock to exercise the five-minute expiry branch. The replacement quarantines the job after one attempt. Stale completion and generic requeue affect zero rows. Compatible enqueue returns the same job. Changed input raises `JOB_INPUT_CONFLICT`. |
| Shutdown | The replacement is ready after recovery. The harness signals the registered termination handler over local IPC for portability. The process drains, exits with zero and revokes its heartbeat. Any reported scheduler-lane failure fails the exercise. |

## Focused run

The working source was a clean archive of `a308d3c` plus the two rehearsal files, on Windows with Node 22.23.5, MongoDB 7.0.14 and `009-commerce`. This focused run is separate from the final integrated assessment. Deliberately passing an unknown argument, an inherited test owner or starting the gate directly each produced exit 1. Both files passed Node syntax checks.

The first attempt reached the completion assertions but failed the final HTTP readiness check. Its synthetic role omitted update privileges for three polling paths that issue conditional writes even when their queues are empty. The corrected test role grants update on the platform audit outbox, scheduled sales and checkout attempts. The rehearsal also checks scheduler failure events directly. Application startup, scheduling and readiness thresholds are unchanged.

The fresh repeat exited with code 0. Relative to the first worker's forced exit, the fleet check lost readiness after 29,973 ms, the cursor resumed after 91,845 ms, and the final completion checks passed after 121,742 ms. The count advanced from 32 to 33, with one audit, zero stale completions, one handoff attempt and one held job. The replacement drained cleanly. These are individual observations on this workstation.

SHA-256 of the LF-normalized rehearsal script was `18d9143e11d7f9bd49a833226c6d51a3979a4c43e205d6a14d6cbf8dda835e79`. The gate digest was `6bc72aa0530a0701b7e5074ced7b814d50dd3454719e93ad4a0bd3c8b48795ee`.

## Integrated rehearsal on 5ee4df1

On schema `010-checkout-fences`, the fresh authenticated rehearsal passed. After forced termination the fleet check lost readiness at 29,848 ms. The replacement resumed at 91,727 ms and completed the checks at 121,797 ms. The committed count moved from 32 to 33. The run observed one audit, zero stale completions, one handoff attempt, one held job and a graceful exit. The replacement started before the lease expired and could not take over early. The [ledger](verification-results.json) retains this run separately from the 009 exercise.

## Operating limits

The parent controls a single local replacement and waits for heartbeat loss deliberately. This does not measure an orchestrator's restart delay. The exercise uses one authenticated replica member and one active worker, a synthetic partial plan and an accelerated support lock. It makes no claim about real provider delivery, platform credentials, cluster elections, production backlog, the full five-minute handoff wait or the host's signal delivery.

Keep EA-35 blocked. Require an operator to observe the configured restart budget, readiness routing, alerts and graceful termination on the approved host. Reconcile any held handoff against its original operation and qualified evidence. Do not clear leases, change keys or force provider retries. Review expired cursors and attempt exhaustion before restoring service. See the [worker deployment and recovery contract](../batch-05/10-WORKER-RELIABILITY.md) and [release gates](../08-RELEASE-GATES.md).
