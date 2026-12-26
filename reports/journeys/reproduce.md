# Repeating the local checks

Use a clean, disposable copy of the working tree. Include the workspace packages, scripts, local fixture media, dotfiles used by CI and lockfiles. Keep local environment files, production credentials, .next, dist, node_modules and old evidence out of the copy. Install the locked dependencies in ecommerce-admin, ecommerce-backend/backend, ecommerce-storefront and scripts/verification/browser with npm ci. Ensure local workspace package links point to this same copy. Use Node 22.23.5. The runner refuses to reuse existing build directories.

The run used local Windows Chrome 159.0.8154.113, Playwright 1.62.1, axe-core 4.11.3 in runtime/node_modules, and mongod 7.0.14. For the accessibility check install the optional test-only dependency in the disposable copy with `npm install --prefix runtime --no-save axe-core@4.11.3`. Supply absolute paths to the Chrome and Mongo executables under the names below. Use the repository's isolated runner only. It provisions its own loopback replica set and verifies ownership.

```powershell
$env:SFA_TEST_MONGOD = 'C:/path/to/mongod-x64-win32-7.0.14.exe'
$env:SFA_TEST_CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
$env:SFA_TEST_PLAYWRIGHT_MODULE = (Resolve-Path scripts/verification/browser/node_modules/playwright).Path

node scripts/verification/check.cjs backend
node scripts/verification/check.cjs admin
node scripts/verification/check.cjs lint-admin
node scripts/verification/check.cjs lint-storefront
node scripts/verification/check.cjs build-admin
node scripts/verification/check.cjs build-storefront

# In Windows PowerShell use an array to pass each test file as its own argument.
$integration = Get-ChildItem ecommerce-backend/backend/tests/integration -Name -Filter '*.integration.test.js'
$browser = Get-ChildItem ecommerce-admin/tests -Name -Filter '*.browser.cjs'
Push-Location ecommerce-backend/backend
node scripts/runIsolatedMongo.cjs --indexes
node scripts/runIsolatedMongo.cjs @integration
node scripts/runIsolatedMongo.cjs --browser @browser
Pop-Location

# Run separately for Firefox and WebKit using the locally installed Playwright engines.
$env:PLAYWRIGHT_BROWSERS_PATH = 'C:/path/to/local/playwright-browsers'
$journeys = @('journey-jora.browser.cjs','journey-pitstop.browser.cjs','journey-boxly.browser.cjs','journey-chapter.browser.cjs','journey-forma.browser.cjs')
Push-Location ecommerce-backend/backend
foreach ($engine in 'firefox','webkit') {
    $env:SFA_TEST_ENGINE = $engine
    node scripts/runIsolatedMongo.cjs --browser @journeys
}
Remove-Item Env:SFA_TEST_ENGINE
Pop-Location

# Keep the previous control record from the pre-retirement workspace.
Copy-Item reports/journeys/control.json reports/journeys/control-current.json
# Retain the Firefox and WebKit JSON files in their respective subdirectories.
# Use the latest complete Chromium captures and the matching control records.
# The Chromium group above includes gallery-classic.browser.cjs and
# premium-storefront.browser.cjs. Collect only their public theme evidence.
$sources = @{
    classic = @('modern-general','minimal-general','editorial-fashion','soft-beauty','modern-electronics','fresh-grocery')
    premium = @('express-market','nordic-living','brutalist-streetwear','neon-gaming','single-product')
}
foreach ($source in $sources.Keys) {
    foreach ($id in $sources[$source]) {
        $record = "reports/$source/$id.json"
        $result = Get-Content -LiteralPath $record -Raw -ErrorAction Stop | ConvertFrom-Json
        $files = @($result.views) + @($result.signatureViews) + @("$id-structure.jpg")
        foreach ($file in $files | Where-Object { $_ }) {
            Copy-Item -LiteralPath "reports/$source/$file" -Destination reports/journeys -ErrorAction Stop
        }
        Copy-Item -LiteralPath $record -Destination reports/journeys -ErrorAction Stop
    }
}
./scripts/verification/journeys-report.ps1
node scripts/verification/journeys-gallery.cjs
node scripts/verification/journeys-gallery.browser.cjs
```

The report converter uses PowerShell 7. The capture series in this delivery used the default production build with Turbopack. We repeated the comparison control on webpack to match the reference build. The additional default Next build ran with `node scripts/verification/check.cjs build-deployment` in a fresh output directory. This command only compiles the local app. Browser suites use real isolated API and commerce code. The alternate engines are Playwright's Firefox 153 and WebKit 26.5 on Windows. These runs cannot qualify iOS Safari or Android Chrome on physical devices. All engines use the same guard and the same transactional assertions. The browser harness waits for the deferred session check before forced WebKit navigation. This prevents the harness itself from cancelling a request mid-flight. No browser errors are discarded.

Actual runs used separate disposable copies and named groups. The MongoDB integrations were partitioned into 66 and 34 files. Chromium cases were divided by area into the five journey scripts, the performance control, the CHAPTER import case, three premium suites, 24 Builder files, four storefront files, four checkout files and 24 other files. The same command supports one named test for a targeted rerun. In a long serial run check TAP status for each group. Do not reuse screenshots from an incomplete run.

The initial delivery report supplied the prior unit counts and historical layout control. For performance, run journey-performance.browser.cjs against both independently built versions with the same fixture and harness. Keep each control.json as control-previous.json or control-current.json. The comparison here uses the archived control sample from the 20-theme working tree before retirement. The committed HEAD alone omits the local theme work.

Each journey file can be repeated separately with the same --browser command. The Node runner verifies local process ownership before starting the fixture. It serves a production Next webpack build and a local Vite admin, mounts a fresh two-tenant scenario, uses eight industry-specific products per featured store and intercepts media requests with files in ecommerce-admin/tests/fixtures/journeys. The five scenarios independently reuse the same disposable test host names. Product SKUs and vehicle rules are synthetic. The second tenant is a negative control. No sample data is installed on application startup.

The browser tests use local guest COD with a simulated SMS adapter, the normal OTP verification, server quote, order transaction and merchant dashboard. Tracking creates a local OTP through the test helper, checks rejection without a token, then verifies and uses the access token at the HTTP boundary. Neither real SMS delivery nor a real shipment, email or payment is part of the test. The gallery captures synthetic buyer fields and test designs only. No real order identifiers, private file URLs, keys or fulfillment files are needed for the report.

Run gallery packaging only after the final tests finish writing. The generator reads the public theme registry and checks seven views at 1440px and 390px for each of the 16 visible themes. It verifies 224 screenshots and 16 additional grayscale studies, including SHA-256 hashes, dimensions, routes, states and recorded checks. The offline browser test checks all 240 images, selection, comparison, synchronized scrolling, zoom, keyboard dismissal and reload at screen sizes ranging from 320px to 1920px. To use the portable archive, extract it and open index.html beside its images. To validate an extracted copy, pass its directory as the first argument to `node scripts/verification/journeys-gallery.browser.cjs`.
