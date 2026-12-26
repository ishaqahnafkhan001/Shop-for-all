# Price and commitment contract

## Source of truth

One BDT equals 100 paisa. Use `packages/storefront-theme/money.cjs` through `services/finance/money.js` for exact parsing, checked addition and multiplication, percentage application, largest-remainder allocation and conversion for compatibility. Reject unsafe integers and fractional-paisa results without rounding. Stable line positions break allocation ties. The cart is advisory. A zero unit price is valid. A missing cost or unsupported calculation cannot silently become a zero-cost order.

| Stage | Implementation and invariant |
| --- | --- |
| Catalog writes | Product model, product validation, variant and bulk services. Keep the existing base selling-price floor relative to base buying price. No new margin rule on a promotion, a discount or an explicit option. Validate the final pair together and adjust legacy inherited values once. |
| Display | Shared renderer and public serializer. Pick a representative available option for the card. Detail, option picker and refreshed lines resolve each selected variant. Hold unsupported prices. The checkout review replaces all preliminary totals. |
| Catalog read | `checkoutCatalog` reads every distinct parent in the shop once. `agreement.priceLines` validates the selected option and combined demand for repeated IDs. Stock writes follow parent order. Keep the submitted positions for allocation, movement keys and customer lines. |
| Unit price | Prefer explicit variant pricing, then legacy override, then product selling price. Apply the existing product discount and the single applicable scheduled winner. `orderPricingService.buildOrderLineItem` provides the line and promotion inputs. |
| Offer | The promotion service applies the eligible benefit once. For delivery-only discounts keep the merchandise discount at zero. Save the exact per-line allocation, promotion identity and applicable sale. No client total enters the arithmetic. |
| Payable | Sum exact line totals less exact coupon discounts plus final shipping and the supported zero additional tax. Reuse COD liability and accepted-pricing checks. The order, customer review and reporting share these snapshots. |
| Acceptance | Both adapters call `services/checkout/agreement.js`. The signed terms compare inside the stock transaction. Inventory, proof consumption, redemption, accepted order, consent and job intents commit or abort together. Existing checkout-attempt recovery governs the outcome. |
| History | Use accepted pricing and dated facts. Missing evidence goes to review. Do not use today's catalog or modify old accepted totals. |

For a 1,300.49 unit delivered within Dhaka at the established 80 rate, payable is 138,049 paisa. A change to a zero-price option leaves 8,000 paisa due. Each change requires confirmation. A price of 0.49 with a 10% discount would require a fractional paisa and is held. The customer order history uses the purchased attributes and the snapshot's subtotal, discount, shipping and tax, including zero values.

## Limits

Only COD is selectable for new purchases. Merchant settings and the builder omit unsupported mobile choices. Existing payment records remain intact. No general tax calculation, pickup, arbitrary quantity increment, paid gateway, courier dispatch or money movement was added. See the [agreement](02-CHECKOUT-QUOTE-IMPLEMENTATION.md), [validation](03-SHIPPING-VARIANT-AND-QUANTITY-VALIDATION.md), [promotions](04-PROMOTION-CORRECTNESS.md) and [financial definitions](06-FINANCIAL-REPORTING-CONTRACT.md).
