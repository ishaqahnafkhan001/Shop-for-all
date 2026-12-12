# Remaining release blockers

**Production is blocked.** Local verification authorizes no rollout. Of 108 original launch flags, 63 have implementation awaiting independent review, 29 remain open, five are blocked, ten are in progress and one is contained. All 108 still apply. The [register](../10-ISSUE-STATUS.json) retains original severity, effort, validation history and acceptance requirements.

## Original mandatory findings without a complete implementation

|State|IDs|
|---|---|
|Contained|CO-05|
|Blocked|EA-11, EA-24, EA-30, EA-33, PL-24|
|In progress|CO-13, CO-14, CO-20, CO-39, CO-42, EA-10, EA-19, EA-31, PL-27, PL-33|
|Open in commerce and platform|CO-06, CO-07, CO-08, CO-09, CO-18, CO-21, CO-22, CO-23, CO-25, CO-36, CO-46, CO-49, EA-17, EA-27, EA-28, PL-23, PL-32|
|Open in the frontends|FE-01, FE-02, FE-03, FE-08, FE-09, FE-12, FE-13, FE-21, FE-22, FE-27, FE-28, FE-29|

Titles and original observations describe the audit checkpoint. For current behavior use the latest batch assessment on the same ID. In particular, CO-19 concerns access to reports. The financial meaning and totals of CO-18 reports still need separate review. A reservation-safe receipt does not settle concurrent return eligibility under CO-16.

## Operator gates

1. Inventory inconsistent identities and membership links, historical session and cryptographic key versions, unclassified private evidence, unknown terms, pending quotes, legacy restrictions, previous capacity leases and stock movements. A missing fact remains a review case. No automatic repair or unqualified release.
2. Use an authorized, restricted inspection to check all seven prior receipts and preflight 008-capacity. Inspect duplicate string-valued campaign operation IDs by shop, conflicting index specifications, missing constraints and retained TTL definitions. Confirm budget and subscription indexes, validate backup and restore under restricted roles and approve rollback before applying the additive release. Do not drop historical rows or prior receipts to make verification succeed.
3. Drain old consumers, quarantine unsupported work, and reconcile ambiguous external deliveries. Validate permissions on API, worker, migrator and finance paths. Observe liveness, queue age, stale leases, page progress and overdue timers under the real supervisor. Demonstrate alert delivery, restarts and recovery following actual shutdown. The local heartbeat cannot establish EA-35.
4. Qualify TLS, proxy, custom domains, private storage and key recovery. Independently observe hosted CI on the reviewed revision. Rehearse production-like load, plan edits and backlogs against service objectives. Qualify payment, courier and messaging providers separately before any activation. The existing courier hold, two-person finance boundary and evidence rules remain in effect.
5. Verify provider pricing, remote spend limits, opening liabilities and ownership of unresolved attempts before any paid AI traffic. Both the tenant and platform policies need explicit approval. Production credentials and approval remain absent.

## Owner decisions

- Resolve ambiguous legacy paid terms, retired-tier purchases, pending quotes and restrictions. Effective cancellation keeps fulfillment on hold. Decide whether and how cancelled merchants may resume fulfillment or purchase a replacement term after review.
- Decide how to reduce nonzero staff overages, resolve a missing chosen product in an unfinished downgrade and handle an older oversized plan. No automatic choice of staff to remove. Confirm retention preferences after a completed agreement when a future plan limit changes.
- Approve workload targets and the supported delay between an entitlement change and paged resource updates. Approve historical stock reconciliation, disposition of held shipments and AI spending only after independent evidence.

## Additional observations outside the original 153

These references track follow-ups separately. They create no new original launch flags.

|Reference|Observed behavior and disposition|
|---|---|
|B5-01|A mixed restore and archive could change which products counted during reconciliation. Fixed locally by checking incoming identities even at zero net growth. A real CSV test covers the blocked and completed states.|
|B5-02|An unsupported finite quota could prevent page completion. The plan form also posted derived flags and read a different revision field. Input and version checks and editor payload tests now cover the correction. Existing definitions need preflight.|
|B5-03|A missing optional feature field on a linked plan could give checkout and the storefront different sale prices. Both now use the same defaults. A legacy Pro sale fixture confirms the discounted snapshot.|
|B5-04|Legacy variants missing active flags can display as available before a conditional write refuses them. Review affected records and align the remaining legacy read projections. Never assume an unknown stock balance.|
|B5-05|An older product client without a submission key cannot safely retry every lost response. Ordinary pre-upload admission can also refuse an archive at capacity. Require a stored identity and an authoritative lookup before repeating an ambiguous create.|
|B5-06|A crash between checkout commit and a low-stock alert enqueue can miss that alert. Receipt and shop order jobs were reconciled in the workload. Separate durable recovery for this alert gap remains open.|
|B5-07|A campaign form reload can lose the client operation ID. Same-key retries and concurrent duplicates are protected. Persist and resolve the original identity across reloads before considering CO-42 complete.|

## Recommended Batch 6

Prioritize buyer-reviewed prices, coupon eligibility, variant selection, shipping fallback and stale checkout state. Follow with ledger-consistent reports, correction events and concurrent returns. Close privacy review, evidence custody and tenant closure gaps. Include the unresolved operation recovery items above, real supervision and the remaining release rehearsals in the acceptance plan. No Batch 6 implementation, provider activation or production change is part of this checkpoint.
