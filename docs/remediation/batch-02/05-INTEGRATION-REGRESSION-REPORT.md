# Integration regression report · Batch 2

The original baseline was 117 passes and 15 failures across 132 tests. Two full Batch 2 runs each passed **172/172** on separate owned disposable replicas. The suite contains 34 integration files and 40 additional cases. The index catalog, browser and three-member tests are separate gates. Counts exclude retries and targeted reruns. The test numbers below refer to the MongoDB section in [verification-results.json](verification-results.json).

| Original failures | Current cases | Change and evidence |
|---|---|---|
| Six guest and authenticated checkout failures | 57–62 | Late rollback leaves proof usable. A majority commit with a lost acknowledgement returns the original receipt. Each synchronized race produces one order. The database assertions include movement, stock, promotion, proof, consent, receipt and new-order jobs. |
| Five welcome tests blocked by Job error 86 | 134–138 | Removed the conflicting declaration, preserved scoped uniqueness and awaited model initialization before transactional fixtures. All five execute. New HTTP checks 129–133 exercise real enrollment and rollback with zero mail or SMS dispatch. |
| Two AI HTTP cases with two calls against one expected | 21–22 | Research ran when omitted. Explicit opt-in, per-phase admission and persisted usage preserve the single-call expectations. Cases 11–14 cover denied claims, incomplete or missing data, repair attempts and replay. |
| Prebuilt nesting and limited draft 403 | 161 and 164 | Use the authenticated editor DTO and full draft snapshot. Preserve the sparse forbidden operation as a separate 403 assertion. Case 165 adds malformed saves and publishes. Section constraints and depth 12 remain intact. |

The 13 original P0 cases are COD 72–79, platform authorization 101 and promotion ownership 125–128. All passed. The COD suite verifies containment. It cannot prove real collection, remittance or dispatch exclusivity.

## Additional evidence

- Domain and plan cases 81–84, queue and retention cases 90–93 and migration cases 149–150 cover duplicates, canonicalization, races, historical incompatibility, immediate expiry, interruption, resume and read-only startup.
- Identity cases 48–52, recovery cases 63–71 and privacy cases 94–100 cover two tenants, another customer in the same shop, expired and suspended authority, changed payloads, three contenders, cart limits and private data. The [separate election gate](03-CHECKOUT-RECOVERY-IMPLEMENTATION.md) exercises an acknowledged majority write followed by a forced primary change and a simulated lost reply.
- See [registration and AI](registration-and-ai.md), [Store Builder](store-builder.md) and [customer projections](customer-response-evidence.md) for source review, changed fixtures and residual risks. Tests were run with synthetic owned data. Provider doubles never constitute external delivery, provider billing or webhook acceptance.

## Review of earlier failures

A first checkout barrier included retry sessions in its arrival count. The barrier now synchronizes only the first two independent sessions and retains all response and persisted-state assertions. Subsequent runs exposed transient retry exhaustion under load. The executor checks for a prior receipt between attempts and separates retryable contention from stock exhaustion. An injected worker lookup required a BSON identifier, and the single-use mock needed to observe the subsequent real call. Both corrections retain the one-effect assertions. A late review tightened AI usage completeness and separately removed raw order controller log output. The final order logging and queue error changes passed a focused 32/32 rerun of order privacy, tenant isolation, COD and checkout recovery. The stored evidence distinguishes the full runs from focused reruns.
