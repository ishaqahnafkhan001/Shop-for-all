# Testing and QA

## Executed locally

Node 24.12.0 on Windows. The checked-in CI selects Node 22 on Ubuntu. Installed dependencies were reused. No installation, upgrade, seed, migration, database cleanup, deployment or provider test ran. The API was imported once for each registration count with environment file loading disabled, Redis disabled and no listener. The database remained disconnected. The admin cold-start test used an ephemeral loopback Vite fixture. A new temporary build destination avoided replacing the existing admin dist.

| Validation | Actual result | Scope and limitation |
|---|---|---|
| Backend node test runner | **820 passed**, 0 failed, skipped, cancelled or todo. 23,854.4438 ms. | 71 top-level test files. Includes static source assertions and mocked tests. No persistence test was included. |
| Admin node test runner | **62 passed, 1 failed**. No skips, cancellation or todo. 3,770.438 ms. | 10 test files including a local Vite cache test. Failure below. |
| Admin and storefront ESLint | Both exit 0, no diagnostics in captured output. | ESLint from each installed package. No backend lint or project TypeScript type-check script was identified. |
| Vite production build | Exit 0. Vite reported 1.18 seconds. | Isolated output. Entry and selected chunks are listed in report 09. No claim about runtime navigation. |
| Dependency tree | Three offline depth-zero npm listings exited 0. | Extraneous local WASM helpers, tslib and a backend sharp WASM package were reported. [Lock metadata](dependencies.md) covers entries and integrity flags. No registry audit result. |
| Static analysis | Parsed 799 JS, JSX, MJS and CJS files. 343 distinct Express registrations, 343 matched offline. | First extraction returned 337. The six generated branding routes were added and rechecked. Seven inline handlers have no named graph root. Named trace candidates include database lines for 322 routes. |
| Offline model inspection | 73 exported models, 422 index declarations, connection state 0. | Two incompatible partial-filter definitions persisted through schema construction (EA-13). No database creation or index operation. |
| Synthetic URL equality | Same generated URL for two distinct expiry parameters, equality true. | Offline SDK using fixture configuration. No URLs or credentials saved. No assertion about a provider-side access policy. |
| Pricing and allocation | Subtotals 1,000 and 1,100 BDT at 100 × 10.49 and 100 × 10.50. Revenue 36,000, cost 24,000 and margin 12,000 paisa on a separate discount fixture. 2,000 allocation sums conserved. | Pure service functions. The whole-unit rounding is CO-20. Allocation conservation is independent of eligibility. |
| Stock helper | Mock accepted quantity 2 of 5 with 4 reserved and yielded 3. Quantity 6 of 5 returned OUT_OF_STOCK. | Mock reports a successful update for an admissible physical quantity. This isolates logic in EA-36. It cannot prove concurrency behavior. |

**Suite total** 883 tests, 882 passed and one failed. The additional checks above are not counted as test-runner cases.

### Failure excerpt

```text
ecommerce-admin/tests/product-activity.test.mjs:19:1
uncertain outcomes never read as confirmed failure or success
Assertion at product-activity.test.mjs:21:12
Expected /still processing/
Actual   Product Activity will check for confirmation automatically.
```

`ecommerce-admin/src/utils/productActivity.js:30` explains the difference. EA-32 is a confirmed assertion mismatch, not proof that published products are lost. The administrator workflow does not currently run this suite (EA-31).

## Commands and limitations

[Central command ledger](commands.md) · [Commerce commands](commerce-commands.md) · [Platform commands](platform-commands.md) · [Frontend commands](frontend-commands.md). These record submitted shell batches and their results. Output excerpts are intentionally limited. No secret values were requested from local environment files. Failure of a search to find a match was not counted as test success.

- **Mongo integration and launch scripts withheld.** There are 22 integration test files. The harness clears collections and some tests drop a database. Docker setup and teardown provision services or remove volumes. `docs/testing.md` documents these effects. They conflict with the audit-only data restriction even if an existing database name includes test.
- **Eight browser scripts withheld.** The acceptance fixtures depend on services and state setup beyond the safe local unit environment. Browser layout, actual hydration, cookies, keyboard, screen reader and live redirects remain unverified. No new browser dependency was installed.
- **Next production build withheld.** `ecommerce-storefront/src/app/layout.jsx:1-16` uses Google fonts. `src/app/page.jsx:121-137` can fetch pricing at render time. A normal build may reach outside services and replace existing .next output. ESLint and parsing are the available evidence. Do not treat these as a compilation pass.
- **No advisory or provider assertion.** Registry-backed audits, DNS/TLS, Mongo explain, Cloudinary delivery, AI, Redis, courier, SMS, email, deployment and production telemetry were outside execution scope. Public reference documentation was consulted without uploading source or dependency trees.

## Release regression matrix

The following are required scenarios, including scenarios currently represented only in source or mocks. They were **not** all executed. Use new isolated fixtures, no real targets, two shops with colliding natural keys, frozen Asia/Dhaka time, explicit failure injection and provider doubles. Each issue has a separate required test in [the roadmap](12-REMEDIATION-ROADMAP.md).

| Inputs or fault | Critical workflow | Expected result and evidence |
|---|---|---|
| Missing, empty, null, malformed and unknown fields | Registration, address, order, upload and plan changes | Stable field errors. No user, order, reservation, charge or retained upload. Raw exception suppressed. |
| Zero, negative, fractional, very large, nonfinite and repeated items | Cart, stock, price and return quantity | Reject invalid input before side effects. Bound lines and units. Preserve valid zero-price goods. No NaN, overflow or negative inventory. |
| Multi-variant product, deleted item or price revision after cart | Product, cart and checkout | Explicit option and current stock required. A revised quote needs confirmation. Both checkout paths agree. |
| 0.49, 0.50, percentage, stacked timing, fixed discount and one-paisa remainder | Promotions and finance | Quote, order, receipt, allocation, delivery and partial refund agree under the approved rounding rule. Staff cannot change promotion ownership. |
| Two customers competing for the last unit, two variants in the same document | Inventory and order | Exactly one last-unit sale, one movement and one receipt. A transient conflict with enough stock remains retryable. |
| Simultaneous duplicate submission, refreshed browser, unknown commit result, changed payload | Checkout, manual adjustment, campaign, delivery and invitation | One persisted intent. Same payload returns minimal prior result, mismatched terms conflict. No duplicate charge, stock move or email. |
| No session, wrong role, revoked session, suspended principal, wrong tenant | Every operation in reports 04 and 07 | Deny protected work before data disclosure or mutation. Public responses contain only intended fields. No unrelated job, cache entry or asset change. |
| Correct and stale host bindings, verified custom domain reassigned, signed store and session disagree | Routing and SSR | One authoritative store or clear failure. No cached prior branding, cart, customer or order in the new context. |
| Expired trial, grace end, cancellation and renewal race | Subscription, stock, checkout and jobs | One entitlement decision with no resurrection, duplicate invoice, stale plan effect or lost shipment. Recovery-only functions remain usable. |
| Concurrent last product, staff, image and AI slot, early disconnect | Quotas | Committed usage plus reservations stays within capacity. Failed operations release once. Pending provider cost is reconciled. |
| Delivery before payment, repeat delivery, cancel during pickup, return after deletion | Order and fulfillment | Enforce payment and transition table, exclude stale dispatch, restore stock exactly once, preserve snapshots and record external reconciliation. |
| Two overlapping partial returns, unsellable unit, refund near midnight, repeated settlement | Ledger | Refund never exceeds recorded payment. Sellable receipt reverses cost once. Original month stays immutable. Sum merchant and export figures independently. |
| Two editors, slow autosave, publish after another save, restore, plan downgrade | Builder | Preserve newer draft, reject stale writes, maintain asset ownership, show warnings and converge on the correct revision without changing another tenant. |
| Database failure before each write and after commit, duplicate key, transaction retry | Enrollment, order, billing, support and draft | Roll back staged state or return committed result after reconciliation. No lost credential change, duplicate work or false success. |
| Network loss, reversed response order, storage denial, multiple tabs and expired CSRF | Both frontends | Preserve latest state, provide a retry, distinguish empty from unavailable, avoid replay of acknowledged operations. |
| AI timeout, invalid JSON, provider refusal, repeated image request, untrusted source content | Generation, history and checkout isolation | Bound duration and spend. No unsafe publication or duplicate accounting. Ordinary shopping remains usable. |
| Mail, courier, Redis and media outage, late or duplicate signed event, worker restart | Integrations | Idempotent completion, bounded retries, deduplicated callbacks, private cleanup, durable failed-work visibility and alerting. |
| Backup restore, expired lease, unavailable database and rollback | Operations | Fail readiness, restore within agreed targets, verify each shop's counts and facts, pause side effects until reconciliation succeeds. |
