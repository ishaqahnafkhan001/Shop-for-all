# Implementation roadmap

**Decision requested for the next batch.** Stabilize database constraints, checkout recovery and response privacy before enabling any real fulfillment. Keep the remaining items at design stage until authorized. The order below reflects dependencies and risk, with parallel investigation where possible.

| Sequence | Accountable team | Deliverable and exit evidence | Estimated engineering days |
|---|---|---|---:|
| 1 | Database and QA | Rehearse safe index replacements and startup sequencing, remove six fresh-schema failures, rerun welcome and uniqueness fixtures. Validate rollback from a legacy snapshot. | 8–13 |
| 2 | Commerce and security | Bind idempotency to intent and identity, handle lost acknowledgements, sanitize errors and return only safe receipt/history fields. Both adapters pass all seven recovery scenarios and mismatch tests. | 8–13 |
| 3 | Platform and QA | Resolve two AI retry expectations and two builder failures, set up browser isolation, run the eight journeys and prove required status checks block release. | 7–12 |
| 4 | Identity and security | Current membership, recovery permissions, credential lifecycle, proof ownership and projections. Independent review of both P0 permissions and actor/tenant matrix. | 29–42 |
| 5 | Finance and fulfillment | Approve precision and historical evidence rules, implement collection and reconciliation, atomic dispatch and uncertain provider outcomes, refund reservations and correction events. | 30–46 |
| 6 | Billing and catalog | Operational decision, restricted recovery, invoice and downgrade snapshots, quota commands and versioned reconciliation. | 30–44 |
| 7 | Commerce and inventory | Unify quote and checkout, promotion eligibility, shipping and stock, item identity, order transitions, returns and corrections. | 33–49 |
| 8 | Reliability and integrations | Common outbox, scheduler, lease recovery, fairness, notification boundaries, spend limits, observability and recovery drills. | 21–34 |
| 9 | Storefront and publishing | Public version contracts, conflict handling, client recovery and feature-specific privacy, rendering and access regressions. | 22–36 |
| 10 | Release engineering | Load, restore, regression, independent security and reconciliation sign-off on the candidate. | 10–16 |

The next proposed batch is rows 1–3, **23–38 engineering days**. Start the checkout and browser investigations alongside the index work. Do not accept financial invariants until unique constraints have passed on both fresh and historical shapes. Existing payment holds remain enabled throughout.

## Estimate basis

The original gross estimates were 358 days for all findings and 279 for 108 launch items. The revised launch program totals **198–305 engineering days remaining**. Allow **55–90** more for residual non-gate work, or **253–395** for the overall backlog. These are planning ranges, not elapsed duration. The arithmetic counts a shared service once, assigns its callers to the adopting workstream, and includes regression, review and rollout preparation. Work already implemented in this batch is excluded except for review and unresolved follow-through.

The low end assumes compatible historical data, usable provider identifiers and a single supported currency. The high end allows one migration rework cycle, a second provider reconciliation pass and cross-client compatibility work. It excludes external approval time, disputed financial cases and manual data repair at unknown volume. Re-estimate after counting duplicate keys, measuring incompatible quotes, proving browser isolation and sampling unmatched remittances. Preserve the original gate priority even if a shared change reduces the estimate.

## Policy backlog

- Finance must approve settlement evidence, treatment of partial or over-collection, actual cash receipts versus remittance, refund timing, discount residuals, historical rounding and correction sign-off.
- Product must decide if reused promotion codes preserve aggregate limits, how to handle old invalid promotions, first-order identity, promotion stacking, expired quotes and grace-period sales.
- Operations needs an escalation owner and deadline for unknown courier outcomes, duplicate consignments, provider lookup limits, already dispatched historical liabilities and recovery of held jobs.
- Security must approve legacy session retirement, membership mismatch handling, private media retention, deletion scope and access to emergency operations.
- The release owner must select the browser runtime and isolation method and approve candidate-specific rollback thresholds. COD only is settled. Enabling additional payment methods requires a separate evidence-backed design.
