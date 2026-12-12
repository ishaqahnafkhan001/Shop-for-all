# Batch 2B · Checkout recovery

**Release blocked.** Both order controllers now call `services/checkout/checkoutExecution.js`. Paths in this report are relative to `ecommerce-backend/backend` unless otherwise indicated.

## Transaction contract

1. Resolve the active shop, validate COD and consent, limit carts to 50 lines, 100 units per line and 500 units total, and resolve the actor. These limits are provisional operational safeguards and need workload review. Conflicting item aliases fail. The v1 SHA-256 fingerprint includes the tenant-scoped key, verified actor, checkout session, proof digest, complete sorted-key payload, line order, signed quote, promotion, policy version and contact fields. Changes to ignored client hints can also cause conservative conflicts.
2. Read `CheckoutAttempt` and its exact scoped order on the primary with majority read concern. Replays require matching scope, actor, checkout session, proof lifetime and fingerprint. Recovery status uses a body-only POST and current linked customer or short-lived HttpOnly guest cookie. A matching order key alone cannot recover historical records. Expiry denies replay even if the OTP or receipt still exists.
3. In one snapshot transaction, recheck ownership and proof, claim the OTP, price products and delivery, conditionally deduct stock, persist order and consent, claim promotion usage, insert movements and enqueue receipt and vendor intents. Stock errors require a failed inventory predicate. The scheduled sale reads using this session are sequential. The per-line reads are bounded but still need high-volume profiling. Nothing in this change alters monetary rounding.
4. Immediately before commit, reserve one deterministic tenant/key record outside the transaction with majority acknowledgement, a unique tenant/order pair and an immutable projected receipt. A reservation has **no authority to establish success**. Only a matching committed order can do that. The order, inventory facts and intents commit together. Unconfirmed reservations have no automatic expiry. A crash between reservation and commit can leave a false pending state. Keep it held for operator reconciliation.
5. Use up to four transaction attempts with backoff within a 12-second retry budget and a 4-second commit limit. This is a retry budget, not an HTTP timeout on all database operations. A precommit rollback can retry. A definitive first-commit transient abort can release only its own proposed order and retry. An uncertain acknowledgement triggers an authoritative read and at most one further commit on the same session. Never abort a transaction after an uncertain or successful commit. Follow the [MongoDB Node driver transaction guidance](https://www.mongodb.com/docs/drivers/node/current/crud/transactions/).
6. A successful commit can survive failure to persist the confirmation flag. A subsequent authorized lookup repairs it. A lost reply cannot launch another purchase. Cache, low stock hints and audit follow-up are best effort and may be missed after a crash. Durable vendor and receipt jobs retain normal eligibility and delivery checks. An intent is not proof of email delivery.

| HTTP | Customer handling |
|---|---|
| 201 or 200 | Confirm creation or replay with the original projected receipt. Clear only the matching cart. |
| 202 | Outcome pending. Retain cart and key. Check status without resubmission. |
| 400 | Correct invalid input, policy, promotion, verification or shipping details. |
| 401 or 403 | Sign in or resolve missing or expired authority. No receipt is returned. |
| 409 | Distinguish payload conflict, an in-flight request and actual stock exhaustion. Retry only the unchanged request when appropriate. |
| 503 | Retryable failure with a correlation ID. No driver message or internal state. |

## Rollout and review

The cumulative migration is now `002-checkout` with 74 models. Apply the procedure in [02](02-MIGRATION-REHEARSAL.md) using `--apply 002-checkout <exact-database-name>` for this revision. A prior 001 receipt must match its immutable checksum and be verified. Resume an interrupted 001 using its original release before proceeding. No historical order is backfilled. Before a rollback, pause checkout writers and reconcile outstanding keys. Retain both the order uniqueness constraint and all recovery records. Never clear a pending record simply because one read found no order.

Independent review identified authenticated proof matching, guest variant aliases, commit abort classification and cookie scope. Corrections include proof-bound fingerprints, expiry for both actors, a tenant/session cookie name, alias agreement and exact reservation compensation. The failure harness releases its two-session synchronization barrier before genuine retries so they cannot inflate the initial arrival count.

`tests/integration/checkout-recovery.integration.test.js` checks both HTTP outcomes and state across the six original failures, last-unit and three-way races, lost confirmation, unknown commit, definitive abort, stock conflict, altered requests, foreign actors, expiry, bounded carts and intent outages. The crash boundary is fault-injected at the confirmation write. No separate OS process was killed during commit. The ordinary runner authenticates one loopback member and one PID.

## Batch 2C election check

The separate `scripts/runCheckoutElection.cjs` gate verifies three disposable members, their ports, data directories, process and topology IDs and a replicated run marker. The first startup probe observed a primary still draining. Setup now also requires a writable primary and two secondaries before recording the marker.

`tests/database-indexes/checkout-election.cjs` performs a real majority commit, forces a stepdown on the verified fixture, waits for a different verified primary and injects a missing acknowledgement. The initial request and replay both returned HTTP 200 with one order, one deduction and movement, one coupon and proof consumption, one confirmed receipt and one job per intended notification. The gate passed in two separate runs. This covers a primary change after commit. Mid-commit network partitions, minority rollback and prolonged quorum loss remain untested. See [execution evidence](verification-results.json).
