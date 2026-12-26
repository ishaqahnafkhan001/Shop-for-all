# Exclusive courier dispatch

**Production remains blocked.** CO-13 and CO-14 now share one shipment claim across Pathao and REDX. CO-05 remains contained. No live submission, lookup, webhook, cash collection or remittance was verified. Local results exercise the application with deterministic doubles.

## Claim and replay

The merchant POST routes `/api/admin/orders/:id/pathao` and `/api/admin/orders/:id/courier` retain the existing orders permission, tenant binding and suspension checks. Both enter `services/orders/shipmentIntent.js`. The service loads the current order, shop and subscription in a snapshot transaction with majority writes. It checks fulfillment eligibility, configured pickup, the accepted BDT snapshot and the finance ledger. A client amount must equal the server-derived COD liability. Missing evidence, contradictory pricing, a held or pending financial record, a refund or an inconsistent balance prevents submission. Delivery status cannot establish settlement.

The first successful claim increments the order shipment version and writes the order projection, immutable request identity, active ShipmentIntent and queue job atomically. The generation is scoped to tenant and order. The SHA-256 fingerprint covers the normalized provider request, pickup, delivery address, accepted pricing, tenant, order, generation, payment status and finance revision. The operation UUID binds the job and intent. The job key alone cannot decide ownership.

| Request or observation | Result |
|---|---|
| First eligible request | HTTP 202 with a queued operation. This acknowledges local work only. |
| Same provider and fingerprint while queued or claimed, with matching live job | HTTP 202 for the existing job. No new generation. |
| Competing provider or changed request | Conflict. The original intent retains ownership. |
| Handoff already started, missing job, ambiguous result or incompatible prior evidence | Stop for review. A failed HTTP response does not authorize a new submission. |
| Prior generation marked confirmed_failed with matching positive failure evidence and no provider reference | A new explicit request may create a new generation after normal validation. |

## Worker boundary

The worker checks the running job lock, tenant, persisted payload, active operation, current shipment version and state. It claims a 60-second intent lease with a new owner and incremented fence. It rechecks authorization, subscription access, request fingerprint, pickup and COD liability when moving to submitting. These checks use the current operational subscription so renewal by itself does not invalidate an existing obligation. Absent or insufficient entitlement requires review.

| State | Consequence |
|---|---|
| not_dispatched | No new intent has been claimed. Check historical markers and pending jobs first. |
| queued, claimed | No parcel request has been issued. The owner must win the submitting transition. An expired claim may be reacquired under the current job lock. |
| submitting | The transaction committed permission to issue the request. Assume the courier may have received it even if local completion is missing. |
| accepted, in_transit | Preserve the operation and provider reference. No second provider or stock restoration. |
| delivered | Retain the completed generation and fulfillment evidence separately from payment. |
| confirmed_failed | Only the adapter can attest non-acceptance for this operation. A timeout or arbitrary error cannot do so. |
| cancelled | Preserve the pre-handoff cancellation and its inventory evidence. |
| unknown, reconciliation_required | Keep the active claim and intervention reason. Suppress dispatch and cancellation pending controlled review. |

Provider submission occurs outside retriable database transactions. The owner, fence, operation, state, lease and current queue lock protect local completion. They cannot recall a request already sent or prevent a stalled process from reaching a provider after a local timeout. The application therefore never reclaims submitting work for another send. A missing acknowledgement, invalid reference or failed completion goes to a hold. The worker checks up to 20 expired submissions on its nominal 15-second recovery cycle, moving them to unknown. An expired lease alone never proves non-acceptance.

## Provider and migration requirements

The default `services/orders/dispatchAdapter.js` is unavailable. Only the isolated acceptance preload installs a test adapter. With the default adapter, a locally queued request cannot progress to a live parcel submission. Existing tracking displays are not evidence of non-acceptance. No provider idempotency, authoritative operation lookup, remote cancellation, payment verification or exactly-once delivery is assumed.

Before any rollout, rehearse `005-shipment.json` through the guarded migration after 004-finance. Verify the partial unique active index on shop and order, unique generation, operation and job indexes, the unique populated provider-reference index and the state/lease sweep index. The provider-reference uniqueness scope is conservative and needs confirmation against actual provider account namespaces. Drain older writers and workers before switching versions. Restore rehearsals and operational acceptance remain outstanding.

Preserve legacy jobs and order evidence for restricted review. Jobs without the operation binding cannot authorize dispatch. A legacy tracking number, queued marker, old failed flag or prior job is insufficient to permit replacement. Do not manufacture a generation, relabel a payment, clear a hold, delete an old job or replay historical work. Reconcile against the original tenant, order, provider, operation and physical custody records. Until authoritative evidence and a reviewed intervention procedure exist, retain the hold. No merchant override or automated historical repair is supplied.

## Merchant browser evidence

The order list uses the shipment state ahead of older queued or failed flags. It suppresses retry for queued, submitting and uncertain work. A conflict closes the stale dialog, disables stale actions and refreshes the order. Cancellation requires an explicit reason and a server check. Review cases direct the operator to verify the original handoff.

The guarded Chrome journey `shipment-conflict.browser.cjs` passed 1/1 in 15.35 seconds. It created an isolated COD checkout and opened the Pathao dialog. A second merchant request queued REDX first. The stale Pathao submission received 409 and refreshed to the one queued REDX job. A real worker claim reached a synthetic timeout. A previously opened cancellation form then received 409. Reload showed the unknown outcome, no new dispatch or cancellation action, one active intent, one job and unchanged stock. The provider double saw one REDX call for BDT 1,280. No external request was made.

Reproduce from a clean install with trusted local browser and MongoDB binaries using `node scripts/runIsolatedMongo.cjs --browser shipment-conflict.browser.cjs` in the backend. The targeted admin run also passed 67 tests, full lint and the Vite production build. These overlap the final results in 09. See 08 for cancellation and worker failure scenarios.

## Local failure injection

The isolated worker tests include credential preparation with a lease takeover, subscription renewal, duplicate processing, failure to acknowledge, an untrusted non-acceptance reference, stale completion and a real child exit after the local provider double independently persisted acceptance. The restart sweep retained the old operation in unknown state. A late valid-looking reply is stored only as an observation for intervention. It cannot confer ownership or change an order to accepted. No resubmission follows an expired submitting lease. Only a positively bound non-acceptance receipt in the double permits a replacement generation. The production adapter is unavailable.
