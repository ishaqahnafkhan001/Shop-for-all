# Delivery, variants and quantity

## Delivery

Use the supported district list and canonical aliases in `services/orders/shippingRateService.js`. Normalize case, spacing and the existing Chittagong, Comilla, Bogra, Jessore and Barisal spellings. Unsupported districts and pickup fail closed. Default Dhaka district delivery remains BDT 80 inside and 120 outside. A legacy zone cannot select a cheaper charge. The guest string address is accepted only with a usable address line and a supported terminal district. Phone aliases must match the verified recipient. Configured shops require the signed shop, district, charge, version and rule with the existing fifteen-minute duration. The whole-order proof separately binds the address and final cost. Preserve zero charges and the distinction between a free-shipping benefit and a merchandise discount.

## Product contract

* Use 1–100 whole units per line in increments of one, 1–50 lines and at most 500 units. Unsupported merchant-specific increments and limits have no checkout effect and are rejected as unknown settings. Allow tracked stock without overselling and zero additional tax only. Existing unsupported balances or rules require review.
* Quick Add and Buy Now load the full product for partial cards. Multiple options open the picker and retain the original intent. Only the exact active, available selection may be added. Missing, ambiguous, archived and foreign selections cannot reserve stock. Never replace a removed choice with an arbitrary first variant.
* Cart refresh checks the current tenant and selected identity with cancellation of stale reads. Combined demand must fit sellable stock, including repeated lines. Display from a cache cannot authorize a purchase. The final transaction reloads the selected variant and enforces the reservation floor.
* Fixed and percentage updates use the same base cost policy. Read both old values before making a mixed adjustment. A simple legacy option mirroring its parent follows it once. A separate explicit zero stays zero on a base-price edit. Fractional paisa and changes below the base cost floor fail.
* Check the order's accepted attributes and exact financial adjustments in customer history. Unsupported mobile-payment controls are removed from the settings and checkout editor. The COD-only server restriction remains.

The focused checks include `commerce-agreement.test.js`, `catalog-bulk.integration.test.js`, `inventory-contract.integration.test.js`, `reporting-shipping.integration.test.js`, `checkout-agreement.integration.test.js` and `storefront-release-hardening.test.js`. The workload exercises all three upper bounds, repeated contention and exact inventory effects. Merchant-specific tax calculations, pickup fulfillment and nonstandard increments need separate approved rules before activation.
