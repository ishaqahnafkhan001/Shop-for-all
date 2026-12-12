# Batch 6C · Financial reporting contract

Engineering checkpoint for CO-18, CO-20, CO-37, CO-47, EA-18, EA-19 and PL-32. See [financial corrections](07-FINANCIAL-CORRECTIONS.md) for CO-49. Independent acceptance and release authorization remain outstanding.

## Reading a report

The merchant sales ledger uses `services/orders/salesReportService.js` and `reportingMetrics.js`. The report returns BDT for display and integer `paisa` fields for reconciliation. One taka equals 100 paisa. Parse recorded decimal amounts exactly. Reject fractional paisa and unsafe totals. Keep recorded coupon allocations when present. An older order with only a dated total discount uses proportional largest remainders in recorded line order and carries a warning. No current catalog price enters a historical valuation.

Intervals include the start and exclude the end. The business day starts at midnight in Asia/Dhaka. A date-only end includes that local day. The default covers 30 calendar dates through the current instant. An explicit merchant range may span up to 366 days. Comparisons use the preceding equal calendar span with equal elapsed time. Billing uses the current Dhaka calendar month to date. Platform reports use 1–365 calendar days. For dated events, edits to an operational record never shift the reporting date.

| Measure | Source and treatment |
| --- | --- |
| Booked order value | Sum the accepted COD receipt totals at order creation, including shipping and tax. Validate tenant, order, currency, quantities, line arithmetic and components. Subsequent cancellation leaves the historical booking intact. A missing or inconsistent accepted receipt makes the monetary subtotal unavailable. |
| Placed orders | Count server-created, nondeleted order documents once. Product counts use distinct product IDs per order. One purchase can count for several products. A cancellation after placement remains a placement. |
| Delivered merchandise | At the recorded delivery, sum each line gross once and subtract the accepted discounts. Pending or cancelled undelivered orders make no contribution. Archived or deleted products keep their recorded identities and titles. |
| Net product sales | Delivered merchandise less completed product refunds, including the signed effects of approved corrections on their approval dates. A refund in a later period can produce negative sales. |
| Product cost and gross profit | Multiply each recorded unit cost by delivered quantity. Reverse cost for quantities physically restocked on the receipt date. A historic pre-receipt refund with recorded inventory restoration retains that legacy treatment. Missing or ambiguous costs make affected cost and profit unavailable. Gross profit equals net product sales less net product cost. |
| Shipping and tax | Delivery charges and tax enter separate columns at delivery. Refunded components use the refund date. Neither contributes to product sales. Courier expenses have no verified ledger and remain unavailable. |
| Claims and completed refunds | `receivedClaimsPaisa` measures the product claim value recorded when goods are received. Completed refunds split merchandise, shipping and tax by settlement event. A receipt does not establish disbursement. An outstanding lifetime liability requires the full order and return history, including earlier open claims. Never infer it from the difference of two period flows. |
| Verified collection and remittance | Sum authenticated paired finance approvals by recording date. Subtract valid reversals on their own dates. Invalid or unavailable evidence makes the flow unavailable. Never infer either movement from delivery or a payment flag. |
| Platform subscription receipts | A successful subscription approval writes a dedicated receipt in the invoice transaction. Gross by plan uses receipt-time plan and cycle. Net subtracts the actual amounts of independently dated subscription refund facts. This stream excludes merchant sales. |
| Corrections | A separate inverse fact reverses the original components on its own occurrence date. The original event remains in its period. |

A delivered average appears only when its paisa numerator divides exactly by the positive delivered order count. Dashboard, Advanced Analytics, inventory revenue and product rankings, Growth Center, export and daily rollups use the same sales calculations. Bestsellers rank by delivered units, then net sales and identifier. Stock movement uses the same day boundary. Low stock tests each active variant against an explicit nonnegative threshold, including zero, or the saved variant, product and default thresholds in that order. The dashboard has a 30-second cache. CSV exports distinguish unavailable cells from numeric zero and include warnings and exact reconciliation fields.

## Integrity and workloads

- Reads use a consistent MongoDB snapshot for the financial report and its comparison. The report scans by shop and interval, with scoped lookups to match legacy sources to immutable facts. Reads use bounded cursors, time limits and a 10,000-row cap per source. An oversized selection fails instead of displaying a truncated total. Missing, ambiguous or invalid evidence carries review warnings. A final review added link checks for dated orders and refunds inside the bounded joins. A dangling, mismatched or duplicated reference makes coverage incomplete and cannot trigger fallback valuation. Historical rows with no valid date require a clean preflight from the separate audit below.
- Growth and daily rollups share placement counts. Only supported storefront observations can inform views, cart additions or checkout starts. Public observations cannot set orders, sales, collection, refund or remittance. The existing ingestion boundary rejects identity and purchase assertions and checks current shop products. Anonymous observations can still be noisy. Consent and retention remain independent operational responsibilities.
- `scripts/runAnalyticsRollup.js` derives a Dhaka day within the raw observation retention window. A stable shop cursor processes one transaction per shop. Unique shop/day and shop/product/day rows are replaced with recomputed values. Removed contributions reset on rerun. Incompatible rows at the same key require review. The compatibility fields `revenue` and `deliveredRevenue` both represent net product sales. `orders` counts placements, `deliveredOrders` reflects signed deliveries, and `netSalesPaisa` is exact. Legacy UTC rows must be reconciled independently.
- Subscription receipts use the approval date and payment identity. A supported refund needs its own dated immutable fact and evidence identity. The reader validates currency, tenant, invoice, receipt date, payment identity, uniqueness and cumulative cap. A legacy refunded payment without such evidence, unmatched invoice count or inconsistent history blocks net reporting. It supplies neither a refund date nor an amount. No refund posting endpoint or payment processor was enabled.
- The additive `009-commerce` migration covers financial facts by shop/order/kind, kind/date, a partial payment/kind index and finance approvals by shop/event/date. Existing shop/date, order creation, invoice payment and unique fact indexes remain required.
- Remaining scale risks include prior-purchaser lookups for selected customers, detection of undated historical refund statuses across the platform, high-volume tenants, and per-product rollup writes within a transaction. The 10,000-row guard also applies to platform selections. Validate these against expected production distributions before raising limits. The focused plan check below covers the tenant fact range only.

## Read-only history manifests

The explicit-connection reader `scripts/audit-reporting-history.js` disables automatic index and collection creation. It accepts an authorized shop ObjectId, a section and an optional continuation. There is no ambient environment-file loading. Use the `REPORTING_AUDIT_URI` variable only with an independently authorized read-only target. The service returns IDs and diagnostic codes, excluding private evidence, credentials, contact information and monetary details.

| Section | Continuation | Scope |
| --- | --- | --- |
| `orders` | Previous `after` value | Legacy major units, missing accepted evidence, historical costs, delivery links and dates |
| `returns` | Previous `after` value | Missing settlement facts, invalid dates, amount allocation and delivery conflicts |
| `facts` | Previous `after` value | Duplicate logical identities, inconsistent keys, dates, delivery cost, refund and correction links |
| `payments` | Previous `after` value | Missing receipts, major units and unverified subscription refunds |
| `rollups` | Required Dhaka date in YYYY-MM-DD form | Missing or incompatible daily records and disagreement with placement, delivery and monetary totals |

The default page scans 50 rows. Continue until `after` is null, even when a page has no findings. Use a stable audit snapshot for a complete multisection inventory. An evidence-limit finding requires separate investigation. Do not use this output to rewrite receipts or execute repairs.

The synthetic manifest returned `INVALID_DELIVERY_DATE`, `LEGACY_MAJOR_UNITS`, `MISSING_COST` and `MISSING_DELIVERY_FACT` for an undated delivered order. A conflicting return produced `INVALID_REFUND_DATE`, `MISSING_REFUND_FACT` and `REFUND_CONFLICT`. Both malformed duplicate facts were detected. The second tenant reported zero matching facts. The rollup mismatch remained present after inspection. No historical merchant data was read or repaired.

## Checkpoint evidence

Focused verification used the archived `a1ed0be` base with the 6C changes, Node 22, offline dependencies and a guarded disposable MongoDB 7 replica. Runs overlap and should not be summed.

| Run | Result |
| --- | --- |
| Reporting/shipping, financial ledger, COD finance, finance refunds | 32 of 32 passed |
| Finance reporting, subscription lifecycle, billing hardening, subscription architecture | 22 of 22 passed |
| Expanded finance reporting, reporting/shipping, response privacy | 18 of 18 passed |
| Finance reporting after receipt and correction validation changes | 7 of 7 passed before the final dangling-reference assertions. The [integrated run](13-REGRESSION-VERIFICATION.md) also passed the expanded assertions. |
| Reporting metrics, super-admin production hardening, security hardening | 63 of 65 initially. The isolated admin dependency was missing and a source assertion expected the old inline aggregate. Installed offline dependencies and expanded the existing assertion to cover bounded shared calls, projection, limits, indexes and exclusion of mutable totals. Rerun passed 65 of 65. |
| ESLint on the five changed admin pages | Passed |

The period query ran against 513 synthetic facts spanning two shops and multiple dates. MongoDB chose an index scan, returned one row, examined one document and two keys. The repeated-variant fixture counted two units and one order, discounted all 246 paisa and preserved unknown profit. Subscription fixtures recognized 12,345 paisa in January, subtracted 521 and 631 paisa in February and withheld net after an excessive refund. These checks do not establish platform capacity, prove historical completeness or confer release approval.
