# Architecture decisions and service specifications

**Scope.** Retain the modular monolith, Express, MongoDB transactions, React admin, Next storefront and shared renderer. Keep domain-specific commands and projections in the existing service modules. COD only is confirmed for this release. All changes below are proposals unless expressly listed in [the patch report](06-P0-REMEDIATION-REPORT.md).

## 1. Identity, tenant and permission policy

Resolve a signed session against current Account, User, session version and role. For tenant staff, require a live ShopMembership joining the same account, legacy user, role and shop. Resolve the canonical shop independently from a verified host or explicit authorized selection. Deny all disagreements, missing links and disabled principals. Never take ownership from JSON, a token hint or an object ID alone. Use a proof-bound, expiring guest actor for narrowly defined storefront operations.

Return an immutable actor, tenant ID, membership version, granted capabilities, assurance time, policy version and tenant restrictions. Each named command declares required capabilities, assurance and projection. Default deny unknown operations. Recheck at sensitive writes with a version predicate. Revoke all relevant sessions on password or privilege changes, rotate CSRF state and refresh UI state by session generation.

| Operation | Mandatory decision | Data boundary |
|---|---|---|
| Public catalog, quote | Verified tenant resolution, publication, store visibility, effective features | Published fields only. No internal cost, plan or media state. |
| Checkout | Eligible store, verified contact and current quote. Require own current membership for an account order. | No account association by unverified email. Return a purpose-specific receipt. |
| Private order or return | Active customer in this shop plus matching buyer, or a scoped order proof where expressly allowed | Match order within shop and buyer before issuing evidence-upload permission. |
| Merchant command | Current staff grant, resource ownership, plan eligibility and required verification | Scope every nested ID, aggregation lookup, populate, count, unique key, export and file key. |
| Platform action | Current linked platform role, explicit capability, fresh authentication for sensitive actions and recorded reason | Resolve the target explicitly. An operations grant cannot authorize a billing action. |
| Worker | Trusted stored intent, tenant match, current resource version, lease and obligation policy | Reload with the tenant key before each external effect. Ignore queued authority or settlement claims. |
| Recovery | Active actor authorized for the precise restriction | Permit only named recovery reads, documentation, payment or appeal actions. Exclude growth mutations. |

Expose methods such as `orders.forBuyer(ctx, orderId)` and `products.reserve(ctx, line, session)`. Require a validated scope and build the filter internally. Do not accept arbitrary predicates, pipeline stages or update objects. Give cross-tenant support operations separate audited methods and narrow response types. Return a uniform inaccessible-resource response where resource existence is private. Test every capability against two tenants, a removed membership, a downgraded role, stale session and blocked shop.

## 2. One checkout transaction

Guest and signed-in controllers adapt their existing request formats into `quote(actor, intent)` and `place(actor, quoteId, key, fingerprint)`. The guest adapter verifies phone, tenant, purpose and delivery contact and never silently claims an account. The authenticated adapter derives the buyer and verified communication destination from the current identity. Both require explicit consent version and a non-reusable checkout proof. Retry reads require the same authenticated actor or a purpose-bound guest receipt secret.

1. Normalize each line to product ID, explicit variant ID, selected options and bounded positive integer quantity. Merge identical selections before validation and persist a stable line ID. Reject stale options, mixed tenants, unbounded carts, missing variants and unavailable items. Enforce min/max and reserved stock in the write predicate.
2. Resolve server-side base or variant price, eligible scheduled sale, deterministic tie break, coupon scope, prior purchase eligibility, discount allocation, tax and delivery district/rule. Require an active, configured shipping rule. Include service, currency, configuration versions and any discounts. Reject ambiguous sale stacking until a rule is approved.
3. Persist an expiring quote with final per-line and order totals, address digest, policy version, revisions and eligibility inputs. Return a summary for explicit buyer confirmation. Reprice before commit. If the accepted amount, selection, entitlement or delivery terms changed, return a replacement quote and require confirmation.
4. Hash a canonical, versioned representation of shop, actor/guest proof owner, normalized lines, quote and version, delivery contact/address, method, coupon and consent. Uniquely index shop, actor namespace and request key. Same fingerprint and completed receipt returns the stored projection. Changed fingerprint conflicts. While pending, expose only an authenticated status lookup. Never log reusable tokens.
5. Within a replica transaction, claim the attempt, verify current eligibility, consume proof, conditionally reserve quota and redemption, deduct stock in stable ID order, append inventory and consent records, persist order, receipt and notification/outbox intents. Use sequential session operations. Require matched counts and abort on any failed precondition. Side effects occur only after commit.
6. Retry transient transaction failures within a budget using the same key. On unknown commit, resolve the original transaction and read the durable receipt from the primary with majority semantics. Keep an unresolved attempt pending until decisive. Do not abort an already committed session or start an independent purchase. Send safe error codes, never storage details. Recover the original receipt after browser storage loss.

## 3. Money and recognition

Use currency BDT plus integer paisa for new canonical values. Parse strict decimal strings at boundaries, reject non-finite, out-of-range or unsupported precision and check every multiplication and sum. Use exact integer intermediates and serialize safely. Keep signed corrections separate from nonnegative charges. Preserve rates as rational terms or explicitly scaled basis points. Amounts, percentages, credit balances and usage counts have different units.

Proposed invariant in paisa is `gross = sum(unit × quantity)`, `payable = gross − allocatedDiscount + netShipping + tax`. Sum of allocations equals the authorized discount. Cap discounts at eligible value. Proposed residual allocation uses largest remainders and stable line-ID ties. Approve the rounding stage, tie rule and tax basis with Finance before changing quote behavior. Reject or quarantine unrepresentable legacy values. Retain the original accepted total, calculation version and source. See [inventory and migration](07-DATABASE-MIGRATION-PLAN.md).

Delivery establishes a fulfillment event. Collection requires evidence linked to shop, order, currency, amount, provider reference and verification time. Remittance reconciles provider fees and payout batches independently. Refunds consume collected funds, accounting for pending holds and prior reversals, and cannot exceed the remaining attributable component or line. Corrections reference the original fact without mutating it.

## 4. Coordinated state machines

Each command specifies the expected tenant, entity version, allowed source state, evidence ID, idempotency key and actor. Perform related changes, events and intents in a single transaction using conditional writes and incremented versions. Return a stable conflict if a concurrent writer wins. All omitted transitions fail. Map legacy labels explicitly on reads and quarantine unknown combinations.

| Machine | Allowed progression | Preconditions and compensation |
|---|---|---|
| Order | Pending → Confirmed → Processing → Shipped → Delivered. Pending, Confirmed or Processing → Cancelled. Delivered → Partially returned → Returned, or Delivered → Returned. | Require validated dispatch before shipment, carrier or authorized delivery evidence before delivery. Cancellation requires no accepted or uncertain shipment. Restore stock once. Correct erroneous delivery with linked reversal and review. |
| Payment | COD due → Partially collected → Collected, or due → Collected. Due → Voided on confirmed cancellation. Zero payable → No balance due. | Verified collection reference must be unique. Quarantine mismatches. Partial collection remains on hold for this release. Reversed collections create compensating cash events. Track remittance separately. |
| Shipment | None → Queued → Claimed → Submitted → Accepted → In transit → Delivered or Returned to origin. Pre-submit → Cancelled. Submitted → Unknown → Reconciled accepted or Confirmed failed. | One open dispatch per order. Cancel claims conditionally. A late acceptance after cancellation records tracking and an intervention intent. Require confirmed non-acceptance before resubmission. |
| Inventory | Available → Reserved → Deducted. Reserved → Released. Deducted → Restored on confirmed pre-shipment cancellation. Received return → Inspected → Sellable or Quarantined. | Version stock per variant. Use an immutable movement key per order line and cause. Keep tombstones for deleted items. Write off damaged units with authorization. |
| Return | Requested → Approved or Rejected. Approved → Received → Inspected → Closed. Requested → Withdrawn. | Reserve quantities atomically against delivered line IDs. Release rejected or withdrawn units. Require final disposition and no unresolved refund before closure. |
| Refund | None → Requested → Reserved → Submitted → Settled. Requested → Denied. Submitted → Unknown → Settled or Confirmed failed. | Serialize on order refund revision. Reserve eligible balance and component shares before a payout. Release only after proved failure. Settle via a unique reference and append a negative fact. |

## 5. Operational eligibility and subscription commands

`decide(shop, actor, operation, asOf, resource)` returns allow/deny, reason set, permitted recovery actions, plan version, quota version and decision expiry. Use one clock and one effective subscription snapshot at purchase, API, worker and scheduler boundaries. Any applicable denial wins. Re-evaluate before commit. Cache only until the nearest deadline and invalidate by version.

| Dimension | Decision |
|---|---|
| Trial or active | Allow purchased capabilities inside a verified interval with available quota. A trial needs a real deadline. |
| Grace | Use an explicitly dated, approved capability set. Default deny new paid obligations when the rule is missing. |
| Expired or cancelled | Stop new sales and new quota consumption at the effective boundary. Permit authorized recovery and required existing-order actions. |
| Billing suspension | Permit billing recovery. A confirmed renewal can clear only the billing cause. |
| Verification suspension | Permit verification correction and appeal. Require independent compliance clearance. |
| Manual restriction | Require a recorded scope, issuer and reviewed release. Preserve all other causes. |
| Existing obligations | Permit narrowly authorized fulfillment, returns, refunds or reconciliation where safe. A hard risk hold routes to review. Never abandon an existing shipment because plan version changed. |

Maintain a unique quota bucket by shop, resource and period. Reserve with an atomic capacity predicate and operation key in the write transaction. Consume once at commit. For multi-step uploads, expire reservations only after checking the operation outcome. Never release on a client disconnect alone. Reconcile with actual committed counts. Renew against the current invoice revision and immutable payment evidence. Advance from the effective paid-through date once, protected by a receipt key. Persist scheduled downgrade and merchant selections separately from reconciliation work. At cutover, apply reversible resource restrictions and preserve content. Lifecycle scans recheck observed version and deadlines. A stale scan cannot replace a newer renewal.

## 6. Durable operations and provider decisions

Persist outbox rows in the domain transaction with shop, aggregate version, event ID, payload schema, available time, priority and opaque references. Use a unique shop plus operation kind plus business key. A unique inbox receipt handles duplicate delivery. Separate scheduler heartbeats and cursor-based scans from the consumer loop. Cap per-tenant concurrency and rotate queues by age and tenant. Reserve capacity for refunds and expiring obligations.

A claim atomically sets owner, lease expiry and increasing fence. Heartbeat and completion require the current fence. Reclaim expired pre-effect work. A stale owner cannot finish another claim. Record an attempt before leaving the process. A database fence alone cannot recall an external call. Use a provider idempotency key where supported. Start with a proposed five-attempt cap, exponential delays with jitter, retry budget and dead-letter review. Timeout after submission enters an uncertain state. Alert on oldest age, lease churn, unclaimed intents, unknown outcomes and dead letters.

| External effect | Identity and safe retry | Reconciliation when outcome is unclear |
|---|---|---|
| Pathao and REDX | Shop, order and shipment generation across both providers. Bound token and creation timeouts. Retry only proved pre-submit failures. | Lookup merchant reference and tracking. Hold all providers until resolved. Reconcile late success with cancellation and cash expectation. |
| COD remittance, invoice payment and refund | Provider event, currency, amount, shop and original allocation. Unique immutable receipt. | Match statement, receipt and ledger. Route differences and duplicate references to finance. No automatic second payout. |
| Email, SMS, OTP and campaigns | One intent per recipient, purpose, entity and version. Rate-limit by identity, redact content, honor expiry and consent. | Use accepted delivery ID, webhook ordering and suppression records. Suppress uncertain repeats. A fresh user-authorized OTP supersedes the old proof. |
| Cloudinary and other assets | Tenant-owned upload intent, immutable asset ID and expected checksum. Retry verified missing uploads only. | Fetch metadata, verify owner and references, reconcile abandoned intents. Delete only after retention and a second no-reference check. |
| OpenAI | Tenant operation ID plus complete input digest including media. Reserve spend before each provider attempt. | Recover stored result and usage receipt. Quarantine ambiguous cost and incomplete generation. No automatic paid replay without a safe key. |
| Cache, public revalidation, analytics and audit | Versioned event and idempotent upsert or monotonic invalidation. | Compare high-water marks or aggregate facts and replay missing events without double counting. |

## 7. Store builder and public reads

Store one monotonic public revision per shop and a draft ID, draft version, base public revision and field scope per editor. Save by expected draft version and retain the response only if it matches the latest client generation. Preserve unsent edits and show a merge view on conflict. A discard deletes only the confirmed draft version and matching local recovery entry.

Publish in a transaction after resolving current grants, validating asset ownership and normalizing the shared schema. Compare both public and draft versions, merge only allowed field paths, append a revision snapshot, increment the public counter and emit revalidation. Delete the exact consumed draft only. Abort on a mismatched predicate. Branding, SEO, settings and homepage writers all participate. Restore creates a new revision from a scope-aware diff and never rewinds a counter. Keep unrelated fields and active drafts. Require explicit resolution for overlapping changes.

Use one versioned renderer contract for preview and public reads, with preview-only action adapters and identical content normalization, promotions, visibility and viewport rules. Pin assets through live, draft and retained revision references. Cache by shop, public revision and content generation. Invalidate peers and let clients recover missed events by version. Test two editors, delayed responses, stale restoration, cross-shop assets, rename, publish while autosaving and cache failure.
