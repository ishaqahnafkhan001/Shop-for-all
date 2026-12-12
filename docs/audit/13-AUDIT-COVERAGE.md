# Audit coverage and verification record

**Snapshot** `ai-sug` at `4eec48a82ef038025ca55a5ab229d752d954af39`, 12 December 2026. Original worktree clean. The application was reviewed read-only. All repository additions are audit documentation. No fixes, package installations, database writes, migrations or deployments were authorized or performed.

## Persistent checklist

- [x] Enumerate tracked tree, confirm branch and locate applicable instructions.
- [x] Map application entry points, middleware, package links and deployed roles.
- [x] Inspect locks and environment references, trace identities, routes and persistence candidates.
- [x] Review commerce, financial events, subscriptions, storage, AI and lifecycle jobs.
- [x] Compare dashboard, builder, shared presentation and storefront behavior.
- [x] Inspect operational setup, deployment, recovery needs and theoretical scale.
- [x] Run the safe local test subset, collect results and record limitations.
- [x] Recheck high-impact findings and reconcile independent module reviews.
- [x] Cross-check document counts, source ranges, issue IDs and release criteria.
- [ ] Release-environment proof remains outside this audit. Complete isolated persistence tests, browser journeys, authorized external checks, recovery and capacity exercises before launch.

The initial pass found 337 syntax-level registrations. A second independent local Express stack check found six additional branding operations. The final inventory expands the loop, matches 343 registered method and route pairs and excludes three disconnected purchase-order declarations. No listener or database was used for that check.

## Scope and method

| Snapshot inventory | Count | Handling |
|---|---:|---|
| Tracked files | 1,561 | Recursively enumerated before audit documents. No other nonignored untracked application files were identified. |
| Reviewed or classified paths | 935 | 458 backend-tree, 242 admin, 109 storefront, 62 shared package, 50 documentation, 1 workflow and 13 other root paths. |
| JavaScript family | 799 | Parsed with the installed Babel parser for imports and structure. Production backend calls and route handlers received additional extraction. |
| Other text | 126 | Five lockfiles parsed, 61 Markdown files screened for context, 60 other text files including styles and configuration. |
| Binary assets | 10 | Path and size classification only. No visual or binary content attestation. |
| Excluded tracked paths | 626 | 621 output artifacts including historical source copies, five IDE metadata entries. |
| Models and persistence | 74 model files | 73 exported models. 422 index specifications. 1,433 static operation candidates across 147 files. |
| HTTP inventory | 353 | 343 backend, five proxy methods, five metadata handlers. There are 348 API method and path pairs when counting the proxy and omitting metadata. |
| Detailed findings | 153 | 725 checked source references in 227 distinct files. 64 issue module labels rolled up into the 24 review areas below. |

[Per-file ledger](file-ledger.md) · [Excluded tracked paths](excluded.md) · [Import graph](imports.md) · [Environment names](env.md) · [Lockfile inventory](dependencies.md) · [Schema indexes](models.md) · [Persistence sites](persistence.md) · [Handler traces](handler-traces.md) · [Routes JSON](endpoints.json)

Installed dependencies, .git internals, ignored .next and dist output, live environment files and IDE state were excluded from source coverage. The installed parser, linters, tests, runtime packages, relevant local Next guide and Cloudinary URL helper were used for safe validation. The audit documents themselves are outside the denominator. The screening count describes recursive structural coverage, not 935 manual line-by-line reviews. The 227 cited files are a lower bound on files consulted in detail. No numerical coverage percentage is claimed for dynamic control-flow paths.

## Reviewed modules

A module here is a functional review area across applications. Each row names the main evidence and the most important unverified boundary. See the [executive summary](00-EXECUTIVE-SUMMARY.md) for the overall decision.

| # | Functional review | Evidence and outstanding proof |
|---:|---|---|
| 1 | Repository, architecture and packages | Report 01 and import graph. Confirm dynamic consumers and production bundle. |
| 2 | Enrollment, verification and recovery | EA-02–07, EA-20. Verify proof counters and concurrent completions. |
| 3 | Sessions, staff and platform roles | PL-10–12, EA-01, EA-24–25. Verify active legacy identities and role tests. |
| 4 | Domain resolution and tenant boundaries | Report 04, CO-01, EA-13. Verify DNS and domain reassignment. |
| 5 | API middleware and proxy | Report 07, EA-08–09, EA-26–29, EA-37. Confirm real edge behavior. |
| 6 | Catalog, variants, SKU and import | CO-23–30. Verify simultaneous imports, hidden items and archive recovery. |
| 7 | Inventory and purchasing | CO-11–16, EA-22, EA-36. Verify actual contention and reservation use. |
| 8 | Cart and checkout | CO-02–06, FE-01–03. Verify browser storage and unknown commit results. |
| 9 | Pricing, promotions and scheduled sales | CO-01, CO-07–09, CO-20–23. Ratify rounding and sale precedence. |
| 10 | Fulfillment, shipping and couriers | CO-06, CO-10–14, PL-18. Test late acceptance and duplicate provider effects. |
| 11 | Returns, refunds and payments | CO-05, CO-15–17, EA-12. Prove actual settlement and receipt safety. |
| 12 | Reporting, growth and finance | CO-18, CO-37, CO-47, CO-49, EA-18–19. Reconcile historic data. |
| 13 | Customers, privacy and closure | CO-31, PL-23–24, FE-21. Verify erasure, access and retention processes. |
| 14 | Reviews, badges and vendor identity | CO-36, EA-10, EA-20. Verify access expiry and identity lifecycle. |
| 15 | Subscriptions, payments and plan enforcement | PL-01–09, PL-12–18, PL-32–33. Test billing transitions and stored overrides. |
| 16 | Messaging, campaigns and webhooks | CO-32–35, CO-41–42. Verify actual delivery, bounce and retry state. |
| 17 | Support and super administration | EA-23, PL-10–11, PL-30. Verify role scope and assignment behavior. |
| 18 | AI features and accounting | PL-25–29. Verify provider behavior, spend, data handling and retention. |
| 19 | Dashboard workflows | FE-12–16, FE-21–26, FE-33. Exercise conflicting changes and uncertain responses. |
| 20 | Storefront, SEO and accessibility | FE-01–08, FE-17–20, FE-24. Verify browser and assistive-technology output. |
| 21 | Store builder, theme and shared renderer | EA-17 and FE-09–11, FE-27–32. Compare viewport output and two-tab edits. |
| 22 | Media, storage and caches | EA-10–12, EA-27, CO-40, PL-22. Validate private delivery and peer eviction. |
| 23 | Database, queues, workers and scalability | Reports 08–09, PL-14–22. Verify topology, capacity, lease recovery and backups. |
| 24 | QA, CI, deployment and observability | Reports 10–11, EA-14–15, EA-31–35. Require release evidence. |

## Second review

The independent [commerce](commerce-review.md), [platform](platform-review.md) and [frontend](frontend-review.md) reviews were reconciled with the primary identity, API, data and operations review. The combined record uses CO, PL, FE and EA IDs. The four module JSON files preserve inputs for reproducibility. [14-ISSUES.json](14-ISSUES.json) is the consolidated source of status and priority.

- Rechecked CO-01 against create, update, schema mutability, validation and sanitization. The finding concerns the resulting owner of an originally authorized record. It does not assert arbitrary editing of an existing foreign coupon.
- Rechecked PL-10 against the role list, recent-authentication checks, two route policies and the shared mutation. The extra authentication check does not resolve the missing billing permission.
- Rechecked CO-05 against both order writers, default courier collection, overrides and delivery fact insertion. The current storefront offers COD. Merchant dispatch and provider acceptance are separate conditions. No actual loss was observed.
- Rechecked financial precision and stock calculations with local fixtures. A stock update is conditional and document saves synchronize the nested field. Neither unconditional overselling nor automatic double restoration was established. Examined new facts separately from legacy reporting.
- Removed duplicate primary entries for customer suspension and catalog materialization, retained as CO-31 and CO-38. EA-21 covers only customer order history. The nested cart provider issues no proven cross-shop leak. Deferred imports in the graph establish dependencies, not an initialization crash.
- No evidence supports a live data breach, exact capacity ceiling, a clean advisory report or full semantic proof of all dynamic calls. Validation helpers and identifier matches are review aids only. Operator-controlled infrastructure and actual tenant records were not inspected.

## Remaining verification and record

Use [report 10](10-TESTING-QA-REPORT.md) for the nonexecuted matrix and command summaries, [report 11](11-PRODUCTION-READINESS.md) for operational acceptance and [report 12](12-REMEDIATION-ROADMAP.md) for the work queue. The remaining work requires authorization for disposable database operations, provisioned services, external build dependencies or access to actual release evidence. Do not reuse a persistent customer database. Release blockers remain open.

[Central commands](commands.md) · [Commerce commands](commerce-commands.md) · [Frontend commands](frontend-commands.md) · [Platform commands](platform-commands.md)
