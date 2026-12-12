# Cancellation and worker safety

## Eligibility and execution

- Merchant cancellation uses PATCH /api/admin/orders/:id/cancel with a reason up to 160 characters. The authenticated VendorAdmin or VendorStaff must pass the existing tenant, orders permission, billing and verification checks. Eligible order states are Pending, Confirmed and Processing.
- Storefront cancellation uses the existing shop-scoped POST /api/storefront/:subdomain/orders/:orderId/cancel for both guest and signed-in orders. Pending is the only eligible order status. The existing action-specific, tenant- and order-bound customer proof is required. A tracking token or account cookie alone grants no cancellation.
- Both paths require an intact accepted COD snapshot, unambiguous custody and a matching negative ORDER inventory movement for each accepted line. The original stock arithmetic, line quantities and variant IDs must agree. Existing returns, stock credits, missing products, incomplete history, verified collection and unverified legacy tracking hold the request for review.
- A cancellation transaction fences the matching queued or claimed intent, clears its lease, increments its fence, retires its exact bound job and updates the order. It restores stock on the original tenant variant, updates both stock fields and inserts unique cancellation movements in the same transaction. The merchant or customer reason and timestamp remain in the order. Notification and cache work occurs after commit. A failed response requires re-reading order state.

| Shipment evidence | Decision |
|---|---|
| No shipment and no legacy indicators | Cancellation can proceed with verified inventory history. |
| Queued or claimed with no submission evidence | The worker must still win the submitting transition. A concurrent cancellation invalidates its claim. |
| Confirmed failure with positive non-acceptance evidence | Preserve the terminal intent and evidence. Cancellation can proceed if all other checks pass. |
| Submitting, unknown, inconsistent or held | Deny automatic stock restoration and any attempt to use a merchant status change as acceptance. |
| Accepted, in transit or delivered | Block cancellation. For accepted shipments, the bound provider and reference must match before marking Shipped or Delivered. These transitions update shipment and order together. A delivery fact does not establish payment. |

## Worker safeguards

The courier worker revalidates the job lock, owner and intent fence, order generation, current shop and subscription eligibility, accepted COD liability, provider configuration and original request before the external boundary. A subscription renewal can preserve the existing obligation. Unsupported entitlement or evidence cannot authorize dispatch. Legacy jobs lacking the durable operation identity must not be replayed.

After a durable submitting transition a worker crash, expired lease, missing acknowledgement or transport timeout leaves possible physical fulfillment. Recovery retains the intent and intervention flag. If the order changed or was cancelled outside the normal path, late acceptance records evidence for intervention without resurrecting the order. A local lease cannot revoke a request already issued to a provider.

Review interventions against original handoff evidence, the order and actual inventory custody. Keep unknowns held until the provider can establish the outcome. A verbal cancellation or a missing tracking result cannot release stock. A physical return uses the separate received-quantity procedure. No live dispatch, provider lookup, external cancellation, automatic payout, historical job replay or forced release was authorized.

## Verification

Run `node scripts/runIsolatedMongo.cjs shipment-cancellation.integration.test.js` from the backend with the owned MongoDB runner. The fixture creates actual guest and account checkouts in a disposable replica and uses local courier doubles. Cases cover pending buyer cancellation, tenant denial, worker claims, duplicate merchant cancellation, transaction rollback, stale completion, submission and unknown holds, acceptance, tracking checks, missing stock evidence, queue races and the handoff boundary. The combined targeted run passed 28/28 across ten cancellation, ten refund and eight COD-containment cases. See [regression verification](09-REGRESSION-VERIFICATION.md) for aggregate execution. Provider acceptance, private evidence operations and restored historical records still need independent operational review.
