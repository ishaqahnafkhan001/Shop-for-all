# Browser verification · 12 December 2026

**Final local result — 10 of 10 passed** in 244.83 seconds, with zero failures, cancellations, skips or pending tests. The final run used a fresh installation from the lockfiles and the isolated runner. No journey remains unexecuted. The production release remains **BLOCKED** pending the other release gates.

Batch 1 recorded **0 of 8 journeys executed**. The eight original files include the Add/Edit Product editor. Store Builder has a separate editor, so this batch adds a Store Builder journey as well as checkout recovery. Each journey runs against the actual local web application and a synthetic backend fixture.

## How to reproduce

Use a clean checkout without local environment files. Install from the lockfiles in `ecommerce-backend/backend`, `ecommerce-admin`, `ecommerce-storefront` and `scripts/verification/browser`. Prepare the trusted MongoDB 7 and Chromium executables before isolating the run. The new test dependency is confined to `scripts/verification/browser`.

From the repository root, set the three environment variables below, then run the commands. The browser command also accepts individual journey basenames after `--browser`.

| Variable | Required value |
|---|---|
| `SFA_TEST_MONGOD` | Absolute path to a trusted MongoDB 7 server executable |
| `SFA_TEST_PLAYWRIGHT_MODULE` | Absolute path to the installed `scripts/verification/browser/node_modules/playwright` directory |
| `SFA_TEST_CHROME` | Absolute path to a trusted Chrome or Chromium executable with sandbox support |

```sh
node scripts/verification/check.cjs build-storefront
node ecommerce-backend/backend/scripts/runIsolatedMongo.cjs --browser
```

On a supported Linux runner, `bash scripts/verification/build-offline.sh browser` sets the Playwright path and runs the browser command in a loopback-only network namespace. The local Windows run used application and browser network controls. It provides no evidence for Linux namespace enforcement, hosted CI, deployed configuration or cross-browser support. The storefront used the isolated Next.js Webpack build. Admin used Vite with its API set to the private backend.

## Isolation and evidence boundaries

* `runIsolatedMongo.cjs` accepts existing journey basenames only in browser mode. It rejects local dotenv files, generates temporary signing keys and starts a private single-member loopback replica set. The existing integration and index entry points remain separate.
* `tests/helpers/ownedMongo.cjs` verifies the backend fixture before cleanup and again before frontend or Chrome startup. The checks include the generated database name, PID, command line, data directory, listener, primary identity, membership and private run marker. Each Node test process runs its own API and synthetic accounts. There is no caller-supplied database URI.
* The backend preload blocks external HTTP and sockets, unmanaged Mongoose connections, dotenv and worker startup. Tests use deterministic email, SMS and media adapters. The only collection evidence added for the return journey belongs to a newly created synthetic COD order. No historical record is touched.
* `ecommerce-admin/tests/helpers/isolatedBrowser.cjs` and `browserFrontend.cjs` replace per-file shell launches with restricted child environments. Each frontend must confirm its loopback bind over IPC before use. No signing secrets or database coordinates are passed to those child environments. All browser contexts are new, with service workers and WebSockets blocked. Request routing permits only the owned HTTP origins or test-provided responses. Chrome uses a loopback rejection proxy, scoped bypasses and host resolver restrictions.
* Browser profiles, downloads and screenshots live in the disposable run directory. The runner verifies ownership before cleanup. Browser diagnostic output may include intentionally blocked Vite WebSocket connections and injected HTTP 503 responses. The billing test still requires a working renewal form, an outage message and zero page exceptions.

## Defects resolved while running the journeys

**Cover selection in Add Product** was discovered separately from the 153 original findings. Removing the selected third image promoted the last surviving image. Edit Product already promoted the first. The original reorder assertion failed because the selected cover was wrong before the move. `ecommerce-admin/src/pages/dashboard/products/AddProduct.jsx` now applies the same rule as Edit Product. `product-editor.browser.cjs` also checks the selected cover immediately after deletion, before exercising reordering, failed-save recovery, successful persistence and reload. This is a client correction with no migration, pending independent review.

The reporting fixture now explicitly supplies verified synthetic collection evidence using `tests/helpers/codFixture.js` before attempting a refund and uses a delivery timestamp on the test day. Refund, inventory and financial fact assertions remain in place. The production COD checks were unchanged.

The first launch attempts failed on Windows when the disposable profile and emulated user directories overlapped. Distinct temporary application data directories resolved the startup issue. The first checkout run also exposed an incorrect assumption in the new test about the cookie name. The assertion now checks the per-session digest suffix and HttpOnly flag.

The first expanded run passed **7 of 10** in 279.01 seconds. Three failures required separate corrections.

* In `product-activity.browser.cjs` the previous title field could remain visible while switching between failed submissions on the same route. The test now waits for the requested recovery UUID in the URL and the matching recovered-record status before checking each field. This preserves the original title, media, pricing, stock and persisted-product assertions. The targeted rerun passed in 54.71 seconds, including the exact processing message and a successful automatic GET without a duplicate submission.
* In `product-publishing.browser.cjs` an earlier catalog visit could satisfy the search wait while the current visit was still applying its filters. The refresh wait accepted any list request. The test now requires a filtered request from this visit, rendered pages one and two showing 14 matches, then page two showing 15 matches after the held save completes. It still checks the URL, search, draft status, page and sort parameters. The targeted rerun passed in 42.62 seconds.
* **Store Builder failed to open in Vite** because the renderer imported the variant dimensions CommonJS module by relative path, missing the optimized package entry. This is another newly discovered issue outside the original register. `ecommerce-admin/vite.config.js` now maps that path to the shared entry and includes it in dependency optimization. A cold, isolated Starter test passed after the fix. It verified private autosave, a single published revision, an empty section list, unchanged hero content and the other tenant's unchanged theme. No migration was needed. Independent review remains open.

## Local acceptance evidence

The first complete run on checkpoint `8337ced` plus the browser changes passed **9 of 9**, with zero skipped or cancelled and exit code 0 in 253.62 seconds. It covered all original journeys and the new checkout scenario. This run preceded the additional Store Builder test and the explicit Product Activity copy and polling assertions. It used Windows, Node 22.23.5, MongoDB 7.0.14, Playwright 1.62.1 and Chrome 158.0.8127.109. The six isolated MongoDB and browser policy tests passed, as did lint on the changed admin sources.

The final run used the same Windows tool versions with the locked Playwright package. It verified the private MongoDB process and run marker, and the error output was empty. The billing console recorded one blocked Vite WebSocket and two HTTP 503 diagnostics during the injected timeline outage. The [verification results](verification-results.json) record the individual cases. The SHA-256 of the original `browser-release.out` was `4f13222d9f7f81cb109073c9161c1a250a812c5a2e7533afb585c5442e0ab67c`.

All journey files are under `ecommerce-admin/tests/`. Individual timings exclude runner overhead.

| Journey | Coverage | Final result |
|---|---|---|
| `billing.browser.cjs` | Renewal, annual cycle selection, payment rejection, history pagination, receipt download and a simulated timeline outage | Pass · 15.60 s |
| `catalog-workspace.browser.cjs` | Tab and selection isolation, bulk changes, import preview, error handling and mobile layout | Pass · 17.91 s |
| `checkout-recovery.browser.cjs` | Real guest verification through the SMS fixture, one COD purchase, lost acknowledgement, reload, authorized status retrieval and denied browser cleanup | Pass · 9.26 s |
| `product-activity.browser.cjs` | Pending and saved receipts, automatic confirmation, single-flight status requests, restoration, discard, account boundaries and tab synchronization | Pass · 43.57 s |
| `product-draft-photos.browser.cjs` | Twelve uploads, one injected failure, individual retry, persistence across refresh, reordering and the saved cover | Pass · 14.09 s |
| `product-editor.browser.cjs` | Add and edit, cover fallback and reorder, failed submission recovery, image processing, stock conflicts and the 500-variant limit | Pass · 65.74 s |
| `product-publishing.browser.cjs` | Navigation during save, catalog filters, IndexedDB media recovery, concurrent saves and lost responses | Pass · 29.66 s |
| `reporting-shipping.browser.cjs` | Sales and growth reports, partial outage, CSV export, non-sellable returns, refund records, delivery settings and mobile storefront quotes | Pass · 14.82 s |
| `store-editor.browser.cjs` | Starter Store Builder, private typography edits, tenant isolation, publish and reload | Pass · 11.83 s |
| `super-admin-registration.browser.cjs` | Synthetic issuer and recipient in separate sessions, invitation, mobile registration and sign-in | Pass · 8.77 s |

### Checkout evidence and limits

The browser sent a single order POST. The test obtained the actual 201 response through the same owned Next proxy on numeric loopback, then dropped the acknowledgement before the browser could process it. The checkout kept the cart and the pending reference across reload. The only stored marker fields were the two opaque references and a cart-line key. The test verified the scoped HttpOnly cookie and that the page performed no automatic order retry. After the user action, one status POST containing only the two references returned the same order ID and an idempotent 200 response.

The test made browser storage removal throw during cleanup. The confirmation and full order ID stayed visible, the original cart emptied and no page exception occurred. The private replica contained one additional order with the submitted key, one stock decrement, one inventory log, one checkout-policy consent, one receipt job and one shop notification job. Neither queued job was sent to a provider.

This exercises FE-24 in a real browser alongside the [checkout recovery implementation](03-CHECKOUT-RECOVERY-IMPLEMENTATION.md). It does not establish that a browser which denied the initial session-storage write can recover its references after a full reload. The same-tab fallback still allows a status check while that page remains open. Authenticated replay and concurrent purchases have separate controller and integration coverage. These local results do not grant release approval or independent verification.
