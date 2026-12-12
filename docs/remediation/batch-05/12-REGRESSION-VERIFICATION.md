# Regression and migration verification

Tested implementation 21e5a52 on codex/production-remediation, starting at f85ae4d. The [evidence file](verification-results.json) records the commit paths, source hashes, exact TAP titles, initial failures, final partitions, prior comparisons, schema receipts and workload data. Local results do not grant independent acceptance.

|Check|Batch 4|Batch 5|
|---|---:|---:|
|Backend unit and contract|879/879|886/886|
|Admin unit and contract|67/67|68/68|
|Replica integration|276/276|330/330|
|Chrome journeys|17/17|21/21|
|Original P0 cases included in integration|13/13|13/13|
|Models initialized|78/78|79/79|
|Declared secondary indexes|437|440|
|Three-member election and quorum cases|2/2|2/2|
|Authenticated roles and expected denials|4 and 22|4 and 22|
|Frontend lint and production builds|2 and 3|2 and 3|
|Checkout purchases per workload|200|240 before and 240 after|

The final backend and admin runs cover 89 and 13 test files respectively. The five Mongo partitions cover all 62 integration files exactly once with 50, 65, 79, 56 and 80 assertions reported as tests. Two browser partitions cover 18 files and 12 plus nine journeys. The totals exclude overlapping development runs and have no skips, cancellations or pending tests. All prior test titles remain represented. P0 matches use the exact 13 titles in the previous evidence file. Matching names establish coverage continuity. The underlying fixtures also changed, including the explicit renewal, stale grant and negative downgrade cases.

## Reproduction

Use the [disposable bootstrap prerequisites](01-DEVELOPMENT-BOOTSTRAP.md). The test machines were isolated working copies without environment files, installed from locked packages using the local npm cache. No staging or production service was used. Use separate clean output directories for the two Next builds. Chrome requires a local executable, the locked Playwright module and the successful webpack build. From the repository root use the following PowerShell sequence after dependency installation. Run build-deployment in a separate fresh copy. The Mongo and browser file lists in the evidence can also be run in separate invocations as shown below.

```powershell
$env:SFA_TEST_MONGOD = 'C:\local-tools\mongodb-7\bin\mongod.exe'
$env:SFA_TEST_CHROME = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
$env:SFA_TEST_PLAYWRIGHT_MODULE = (Resolve-Path scripts/verification/browser/node_modules/playwright).Path
foreach ($task in 'backend','admin','lint-admin','lint-storefront','build-admin','build-storefront') {
    node scripts/verification/check.cjs $task
    if ($LASTEXITCODE) { throw $task }
}
$evidence = Get-Content docs/remediation/batch-05/verification-results.json -Raw | ConvertFrom-Json
Push-Location ecommerce-backend/backend
try {
    foreach ($part in $evidence.suites.mongo.parts) {
        $names = @($part.files | ForEach-Object { Split-Path $_ -Leaf })
        node scripts/runIsolatedMongo.cjs @names
        if ($LASTEXITCODE) { throw $part.run }
    }
    foreach ($part in $evidence.suites.browser.parts) {
        $names = @($part.files | ForEach-Object { Split-Path $_ -Leaf })
        node scripts/runIsolatedMongo.cjs --browser @names
        if ($LASTEXITCODE) { throw $part.run }
    }
    foreach ($mode in '--indexes','--workload') {
        node scripts/runIsolatedMongo.cjs $mode
        if ($LASTEXITCODE) { throw $mode }
    }
    node scripts/runRestrictedMongo.cjs
    if ($LASTEXITCODE) { throw 'Role verification failed' }
    node scripts/runCheckoutElection.cjs
    if ($LASTEXITCODE) { throw 'Election verification failed' }
} finally { Pop-Location }
```

Use `node scripts/verification/check.cjs build-deployment` for the Next default bundler in the second copy. Both Next builds matched the two locked font fixtures. Backend tests also ran directly without injected checkout keys. Node 22.23.5, MongoDB 7.0.14, Chrome 158.0.8127.109 and Playwright 1.62.1 ran locally on Windows. The Linux isolation workflow, hosted CI, production bundle routing, provider behavior and deployed supervisor are unobserved. The admin form's changed payload has unit and API coverage. The four new merchant browser journeys cover renewal after expiry, a retained-product downgrade, exhausted quota and cancellation of an accepted order after expiry.

## Migration and recovery evidence

- [008-capacity](../../../ecommerce-backend/backend/migrations/008-capacity.json) adds the plan-work lookup on subscriptions, a unique shop and string operation ID index on customer campaigns, and the AI budget updated-time index. Cumulative SHA-256 is `7d9ceaf8b161bd23ed4e936d0a297704a622fae9958fb86b036f3e5c533603e3`. The seven earlier files and checksums are unchanged.
- The guarded runner exercised empty startup, competing migration writers, interrupted installation, resumption, retained definitions, TTL and unexpected constraints, simultaneous runtime boot and restricted roles. The authenticated rehearsal reported two successful startup checks, all 440 indexes and 22 expected denials. Production data compatibility and a restore test remain outstanding.
- One primary election followed a majority commit and lost response. A separate quorum loss held checkout pending until majority visibility returned. Both passed. The [workload](09-CHECKOUT-PERFORMANCE.md) separately checks unknown outcomes, inventory, pricing, idempotency and replay-related business counts alongside the recovery tests.
- The independent smoke run returned API liveness and database readiness, worker readiness 503 before startup and 200 after heartbeat, a usable plan catalog and local frontend responses. The worker suite separately removed readiness on stop or disconnected Mongo while retaining liveness.

## Initial outcomes and corrections

|Attempt|Observed result|Treatment and successful rerun|
|---|---|---|
|Bare development startup|Missing URI stopped the process. A subsequent trial used occupied ports. Another synthetic catalog lacked a revision.|Documented the missing prerequisite. Discarded the ambiguous port observation, isolated listeners, seeded versioned plans and reran 008 successfully. The original owner environment was not inspected.|
|Lifecycle, quotas, stock and worker development|Focused runs exposed old renewal fixtures, an empty progress summary, interrupted ownership, omitted test inputs, stale notification expectations, invalid AI adapter syntax and a cancellation hold that needed restoring.|See [lifecycle](02-SUBSCRIPTION-LIFECYCLE.md), [inventory](08-INVENTORY-INVARIANTS.md) and [worker](10-WORKER-RELIABILITY.md) for overlapping runs and fixes. A missing summary now initializes before accumulation.|
|Initial combined backend|875/886. Registration transaction, welcome retry classification, low-stock call and eight pricing harness cases failed.|Updated the fixtures to exercise the real transaction, batched query, server authorization and precise uncertainty conditions. The intermediate guarded run passed 886.|
|Operator retry|Five passed, one failed. A platform account without recent authentication received 403.|Kept that denial and tested a real step-up before successful retry. Six passed, followed by nine expanded plan tests.|
|Integrated replicas|Earlier selections covered 310 and then 324 cases. Final review added net-zero exchanges, numeric limits, completed selections, staff revisions, retry and sale-default coverage.|The last five disjoint runs include all 330 cases. Earlier counts do not contribute extra passes.|
|Expanded final selection|24/25. A staff permission change returned 401 before the intended 403 check.|Explicitly tested revoked sessions and signed fresh fixtures using persisted revisions. A new grant remained subject to the original permission and plan checks. Nine of nine plan cases passed.|
|Standalone backend after review|882/886. The four guest price cases relied on the guarded runner to provide a checkout key.|Generate and restore an independent key ring in each fixture. The plain and guarded executions passed 886 each. Production checks are unchanged.|

Mongoose emitted deprecation warnings for the existing find-and-update option. They did not fail the test harness. Raw HTTP traces and fixture keys are excluded from published evidence. No real communications, historical replay, production approvals, financial actions, paid AI or remote deployments occurred.
