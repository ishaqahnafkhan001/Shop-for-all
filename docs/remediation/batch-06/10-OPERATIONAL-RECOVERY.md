# Batch 6D · Operational recovery

13 December 2026 · operator reconciliation and reversible containment · acceptance pending

## Review a shop

Open Super Admin → Reconciliation → Shop recovery. Enter the exact shop ID and select an area. Check the returned name and closure revision. The API requires recent authentication and both reconciliation view and shop read permissions. A shipping, compliance or jobs grant is required where applicable. Return, finance and AI spending references require unrestricted platform review authority. The same checks apply to every page. Private content, contact details, operation keys, proof links, secrets and raw worker payloads stay outside these responses.

Each request scans at most 25 records plus a look-ahead, with a tenant filter, increasing ID cursor, majority read and query deadline. Some checks filter the page after reading. Follow **Next records** even after an empty match list. Use the scanned count and cursor to record progress. A page is a point-in-time aid. Changes between pages, incomplete legacy records and records absent from the database require a separate source comparison. No page certifies that a tenant is clear.

| Review area | What an operator should check |
| --- | --- |
| Open orders | Preserve fulfillment and service access. Inspect unfulfilled orders, outstanding delivery obligations and related checkout attempts. |
| Pending checkout | Match the order reference to checkout reconciliation. Inspect its fenced commit phase and authoritative receipt. Missing acknowledgement does not prove failure. No independent replacement purchase or unconditional retry. |
| Stock balances | Review missing, inconsistent or reserved stock and ambiguous identities. Trace any reservation to its owner. Never release units from age alone. |
| Inventory history and adjustments | Inspect incomplete movement evidence, before/after arithmetic, missing operation fingerprints and unfinished adjustments. Cross-check actual variant, purchase lines and receipts using inventory logs. No automatic backfill or repair. |
| Shipments | Locate the active shipment intent. For an unknown outcome verify provider custody through the approved process. A delayed acknowledgement must not trigger another parcel. |
| Return obligations and finance disputes | Review pending claims, received goods and recorded holds with authorized finance reviewers. Compare private evidence, verified collections and the immutable facts. A recorded dispute remains visible even when separately resolved. Never mark paid or waive a refund from this screen. |
| Failed plan changes | Inspect the failed page and the existing Plan reconciliation progress view. Check operation, version, cursor and current entitlement. Use its scoped retry only after the failure is understood. Include legacy failed plan reconciliations in the review. |
| AI spending | Keep the budget exposure reserved for an unresolved attempt. Check the existing spending records with an authorized reviewer. Do not infer zero spend or replay on timeout. |
| Private evidence | Verify the linked resource and owner. Distinguish expired staging, abandoned data, revoked access and committed material on hold. The existing sweeper conditionally abandons expired staged entries in small batches. Preserve committed evidence pending approved retention instructions. |
| Worker jobs | Compare the lease, handoff, current status and revision with the Jobs page. A stopped worker may leave work to a successor. Confirm the old claim is fenced before resumption. |

## Interventions

The review panel can pause or release new sales only. See [shop closure](09-PRIVACY-AND-SHOP-CLOSURE.md) for its prerequisites. The other controls remain in the resource-specific views. There is no general force action.

The jobs view sends both the reviewed version and update timestamp. A nonempty reason, recent authentication, the specific platform capability and an eligible current state are required. A job with a courier queue, recorded handoff or missing input fingerprint cannot be retried, cancelled or unlocked here. A stale-lock release additionally checks expiry. A conflict or lost acknowledgement requires another read before further action. The database transaction couples intervention with a platform audit outbox entry. Plan retry keeps its operation ID, version and failure-state checks.

For an interrupted plan page, leave the durable cursor intact. Allow the next worker to claim the expired lease and continue in bounded pages. The original worker must lose authority. Escalate changed revisions, disputed side effects and unknown provider outcomes. During a deployment reversal, stop interventions, preserve leases, receipts, outbox entries, evidence and closure revisions, and inspect unfinished work before enabling a compatible worker.

## Evidence and limits

The focused synthetic integration suite covers tenant scope, recent authentication, sale containment and existing order visibility. The inventory history fixture spans a page boundary and includes an unrelated tenant. The existing `plan-work.integration.test.js` exercises interrupted page takeover, a stale completion and cursor resume. `worker-reliability.integration.test.js` covers worker takeover and unresolved delivery. These simulate loss of ownership. They do not establish real provider recovery or a production failover SLA. Consult the integrated verification report for final execution status. External custody checks, historical reconciliation, retention policy and independent acceptance remain open.
