# BDT monetary integrity

## Scope and decision

The owner approved integer paisa for new calculations, rejection of fractional-paisa results, and largest-remainder distribution. Existing tax amounts are validated as supplied. Customer checkout continues its existing zero-tax rule. No historical migration, new tax, cash rounding, payment method or external transfer is introduced.

## New purchase path

The shared implementation in `packages/storefront-theme/money.cjs` is exposed to backend services through `services/finance/money.js`. The same code runs in the renderer, cart and checkout preview. Decimal BDT is parsed from a canonical nonnegative amount with up to two digits after the decimal point. Blank strings, signs, exponents, extra precision, unsupported currencies, unsafe amounts and lossy conversions to the existing BDT number fields are rejected. Numeric values already decoded by JSON or Mongoose no longer carry their original lexical spelling. The checks validate the actual value.

- Integer addition, quantity multiplication, percentage discounts and allocation use checked BigInt intermediates. Stored minor units must be safe JavaScript integers. Rates are represented as decimal percentages with at most eight fractional digits. Exact division is mandatory for a percentage. A nonintegral paisa result raises a hold before purchase.
- Product and scheduled discounts apply to the unit, then the unit price is multiplied by quantity. The guest and signed-in controllers share this calculation. The server ignores submitted prices. Coupon eligibility and shipping remain server derived.
- A coupon's integral discount is allocated over eligible line totals. Each line receives the quotient of its proportional share and the remaining paisa go to descending remainders with ties settled by original line position. Over-allocation is rejected. Refund caps distribute the accepted net value across eligible units in the same deterministic order.
- New orders preserve `acceptedPricing` version 1 alongside legacy BDT compatibility fields. Its shop, order, currency, ordered product and variant IDs, quantities, unit prices, gross amounts, coupon shares, shipping, tax and total must reconcile with the COD liability. A fully discounted purchase must still match the applied promotion and shipping charges. A zero liability supplies no evidence of collection.
- The model generates the snapshot on insert and protects it against ordinary updates and dotted writes. Financial operations call `accepted(order)` again before trusting it. This validates all components against the stored snapshot and refuses missing or inconsistent historical versions. An order save never generates a missing historical version. Privileged raw database access remains an operational control and is outside model enforcement.

## Local evidence

The focused back-end and storefront checks passed 111 tests across accepted pricing, existing COD policy, reporting metrics, scheduled sales, storefront hardening, product editing and subscription plans. Another 66 tests passed for catalog bulk edits, first render, SEO, storefront theme and preview, product edit hydration and presentation. These subsets overlap the final full suite.

The guarded synthetic MongoDB run of `accepted-pricing.integration.test.js` passed three cases. Guest checkout accepted 100 units at BDT 10.49 for a subtotal of BDT 1,049. Signed-in checkout accepted 100 units at BDT 10.50 for BDT 1,050. Both used the existing ten-percent promotion and shipping. Exact snapshot and liability checks, same-key replay, one inventory effect, response privacy and immutable field rejection passed. The third case submitted a ten-percent coupon on BDT 0.49. Checkout returned a hold without purchasing or changing stock. Additional unit cases cover BDT 0.50, exact fractional discounts, unsupported precision, a fully discounted order, unsafe ranges, line allocation, per-unit refund caps and component drift.

## Remaining work

CO-20 and CO-45 still require independent acceptance. A separate commerce review must cover all administrative import and write paths, promotional email templates, reporting and export fallbacks that still consume historical major-unit numbers, and products whose old discounts produce fractional paisa. The accepted checkout snapshot governs new financial commands. Existing financial facts and legacy calculation versions were not converted. Rehearse discovery on an approved scrubbed restore before release. No production scalability or commercial readiness follows from these tests.
