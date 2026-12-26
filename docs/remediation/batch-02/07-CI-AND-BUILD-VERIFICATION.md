# Batch 2C · CI and build verification

**EA-31 remains in progress.** Local runs cannot establish hosted execution or required branch checks. No push, deployment or branch protection change was performed.

## Reproduction

Use [the verification guide](../../testing.md) with Node 22. The Windows runs used Node 22.23.5, MongoDB 7.0.14 and separate clean source trees without application environment files. The trees were extracted from Git, synchronized with the candidate source paths and installed independently. Local application installs used `npm ci --offline --no-audit --no-fund`. The browser tool has its own lockfile, outside application dependencies. After provisioning the browser tool cache, a clean `npm ci --offline --ignore-scripts --no-audit --no-fund` installed Playwright and its core package. The application lockfiles did not change.

| Check | How it runs |
|---|---|
| Unit and lint | `scripts/verification/check.cjs` runs the Node tests and ESLint directly from locked dependencies. A minimal environment blocks inherited application settings. |
| Database | `scripts/runIsolatedMongo.cjs` runs all integration files serially. `--indexes` is an independent exact catalog gate. The election runner uses a separate three-member set. |
| Browser | `--browser` discovers only browser basenames. The guard also checks every expected journey. Local execution used installed Chrome and the locked Playwright package. CI provisions Playwright’s matching Chromium before network isolation. |
| Admin | Vite production build. A separate cold editor journey exposed a CommonJS import in development mode. The exact renderer alias and optimized variant subpath are included in the candidate. |
| Storefront verification | `build-storefront` selects `next build --webpack` for the browser fixture. |
| Storefront deployment configuration | `build-deployment` checks the package build script and runs `next build` with its default Turbopack bundler. Both use the checked-in Next config. Neither build artifact is for deployment. |

The first Turbopack trial failed resolving the Webpack-only filesystem font fixture. Correcting the working directory and embedding the font bytes did not satisfy the native loader. A temporary server now returns exactly two pinned font files by name on loopback for Turbopack. Webpack reads the same files directly. Both checks now compare the emitted WOFF2 bytes with the original fixtures and fail on a mismatch. The storefront production font declarations are unchanged. An upgrade that relocates these internal Next assets requires fixture review. Synthetic API destinations, font acquisition and telemetry settings differ from hosted infrastructure.

## Network and runtime limits

Node test and frontend processes use local-only transport guards. Integration tests use synthetic credentials, mock provider boundaries, a verified MongoDB process and a private data directory. Browser routing, DNS rules, an outbound rejection proxy and disabled service workers add browser-specific controls. No external provider request is part of an acceptance test.

The Linux workflow provisions binary dependencies first. `scripts/verification/build-offline.sh` creates a private network namespace, enables only loopback, then drops privileges before starting the checks. Unsupported namespaces, missing binaries, unavailable browser sandboxing and failed tests cause a failed job. The workflow YAML was parsed locally and the shell wrapper passed Bash syntax checking. The Windows host had no running Docker Linux engine and no ordinary WSL Linux distribution. Local checks used process-level restrictions. Linux namespace enforcement and the hosted Chromium sandbox remain unverified.

The [machine-readable results](verification-results.json) distinguish executions, local test counts, diagnostics and the two build commands. Warnings about deprecated Mongoose options and a Vite plugin timing notice remain maintenance work. No release gate is waived.
