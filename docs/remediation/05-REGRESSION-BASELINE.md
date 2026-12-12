# Regression baseline · 12 December 2026

**Release checks are red.** The before run uses the application at `4eec48a` with the minimum disposable-database test harness and synthetic configuration. The after run uses the patch. Both used Windows x64, Node 22.23.5, installed dependencies and a local MongoDB 7.0.14 executable. No production secrets, data or provider calls were used. [Execution evidence](verification-results.json) includes test ordinals, names, results, source and log digests. The documents exclude raw request logs.

| Gate | Before | After | Result |
|---|---:|---:|---|
| Backend unit, source and shared component tests | 820/820 | 837/837 | Pass |
| Admin tests | 62/63 | 63/63 | Pass |
| MongoDB integration | 103/112 from 22 files | 117/132 from 26 files | Nine original failures and six new fault scenarios fail |
| Fresh model initialization | Six conflicts observed while initializing HTTP fixtures | 67/73 on independent gate | Fail |
| Admin and storefront ESLint | Both exit 0 | Both exit 0 | Pass |
| Vite production build | Exit 0 | Exit 0 | Pass |
| Next production build, webpack with local font fixtures | Exit 0 | Exit 0 | Pass |
| Storefront standalone unit command | None | None | Shared rendering cases run in the backend suite |
| Browser journeys | 0/8 executed | 0/8 executed | Blocked |
| Clean Linux CI, real providers and production topology | Not run | Not run | No deployment inference |

No cases were skipped in the recorded TAP runs. The independent index command was added during this batch. No paired pre-change independent run is claimed. The six declarations are unchanged. Matching by test title, every original failing integration scenario still fails. The extra 20 cases comprise 13 P0 integration tests and seven recovery tests. All 13 P0 cases and the mixed last-unit test pass.

## Verification procedure

Follow [testing instructions](../testing.md) in a clean checkout. CI runs Node 22 and installs from each lockfile. The local comparison used available dependencies and clean temporary source copies without app environment files. Each frontend was built with a fresh output directory, sanitized environment, disabled telemetry, loopback API configuration, external Node fetch/socket denial and Next's packaged font fixtures. `next build --webpack` keeps the verified font path deterministic. This does not exercise the default Turbopack build or Google delivery. These artifacts must be discarded.

The local network controls cover Node transports and these build inputs. They do not constitute an OS-wide network sandbox. The Linux CI build launcher additionally creates a private network namespace, drops privileges and fails if isolation is unavailable. Its Bash syntax was checked locally. Linux execution, hosted downloads, branch protection, independent lockfile installation and CI status checks remain unverified. The archive checksum is from the same distributor. Pin an independently approved digest before relying on supply-chain provenance.

The first Windows setup attempt lost backslashes in the preload path. Subsequent temporary junction arrangements produced false module-identity and snapshot failures (817/820, 819/820 and 773/820, including missing docs in a partial copy). A complete source tree with a single physical shared package graph produced 820/820. The first post-patch unit run gave 829/837 because eight VM fixtures lacked the new real payment imports. Supplying those imports preserved every original price assertion. The final full run passed.

## MongoDB and external isolation

Twenty original integration suites and all eight browser scripts use `launchSafetyHarness`. AI accounting and welcome registration formerly connected and cleaned directly. Both now use the same ownership checks. The guard suite inspects the entire current inventory and checks refusal before browser launch. The eight journeys cover billing, catalog workspace, product activity, photos, editor, publishing, reporting/shipping and Super Admin registration. Their ordinary invocation fails closed. Browser binaries, isolated frontend processes, fixture-only requests, blocked service workers and a non-production origin policy must be in place before running them. No browser automation dependency was added.

The launcher accepts only a trusted absolute binary path plus known suite basenames or the index gate. It spawns an ephemeral loopback process in a fresh directory. PID, version, port, bind address, directory and random set identity are verified before initialization. A single writable member, topology process ID and random control marker are rechecked before handing the client to Mongoose and before each cleanup. Only a generated fixture database on the checked client is cleared. No database drop or shared Docker volume operation is used. Cleanup checks directory identity. An interrupted process may leave a private temp directory. Inspect ownership before any manual cleanup.

Children receive an allowlist of process settings and random test signing keys. The preload disables dotenv and direct Mongoose connections, blocks worker startup, external TCP, UDP and HTTP. Axios, OpenAI and Cloudinary fail closed unless a test installs a synthetic response. Email and SMS use in-process doubles. Fixtures construct synthetic accounts, memberships, shops, products, payment evidence, consent, orders, invoices and returns.

Early runner diagnostics gave 75/112 before AI accounting configuration and index synchronization, then 10/112 when an invalid Shop index blocked fixture initialization. The comparable baseline uses the synthetic V2 accounting setting and awaits all model initializers. Six known model/code combinations emit explicit warnings during HTTP setup. All other initialization errors fail setup. The separate schema gate and explicit welcome index assertions still fail. Some transactional behavior therefore runs without intended constraints.

## Exact failures and regression map

Ordinals below refer to the after run in the execution evidence.

| Suite or gate | Evidence | Outstanding action |
|---|---|---|
| AI HTTP | Mongo 17–18 count two mocked provider calls against one expected | Inspect incomplete-field retry semantics and account for spend. Preserve the original assertions until the provider contract is agreed. |
| Checkout recovery | Mongo 48–53, guest and signed-in pairs | Both roll back a late write then retry once, but return the storage message in HTTP 400. Both commit once, lose the acknowledgement, replay the same order and return abort-after-commit details in HTTP 500. Concurrent duplicates give 201 plus a raw conflict in 400 before a successful 200 replay. Require a safe receipt, pending response or stable conflict. |
| Registration welcome | Mongo 97–101 fail in Job initialization | Repair the conflicting idempotency key index. The five business assertions remain unproven. |
| Store Builder | Mongo 122 and 125 | A prebuilt theme exceeds nesting depth. A limited-plan draft receives 403 where 200 is expected. Reconcile the contracts before changing any guard. |
| Indexes | AnalyticsEvent, SupportStaffInvitation and UpgradeIntent return 85. Job returns 86. Shop and VendorPlan return 67. | Rehearse corrected options and uniqueness under the migration plan. |

| Required scenario | Evidence and outcome |
|---|---|
| Isolation, foreign targets, immutable owner | Backend 204–208 and Mongo 93–96 pass. Includes same code in two shops and simultaneous redemption. |
| Roles, alternate entry, audit and revocation | Backend 154, Mongo 69 and 115 pass. The PL-10 matrix verifies all nine roles, denied state, missing, stale, future, revoked and mislinked credentials. |
| Method containment, liability, zero and refund | Backend 72–77, Mongo 55–62, 64–68, 104 and 106 pass. Includes incomplete historical records and duplicate refund accounting. |
| Duplicate, contention and rollback | Mongo 46 and 54 pass. Cases 48–53 verify the database invariants before failing the HTTP contract. Financial receipt rollback and concurrent refund cases pass. |
| Stale worker and illegal transition | Mongo 56–61 pass for suppressed submission, queued tampering, late response, cancellation and evidence. Dispatch exclusivity and uncertain provider outcomes remain unproved. |
| Sensitive field exclusion | Backend 77 and Mongo 55, 61, 69 pass for the asserted fields. Raw provider and legacy response fields require a separate projection review. Cases 48–53 expose errors. |

EA-31 was confirmed by the missing admin, integration and browser gates. This patch adds the first two and a schema gate. Browser and hosted enforcement remain open. EA-32 was a real copy mismatch. The pending message now includes “still processing” and the automatic confirmation guidance. The original test remains intact. A browser polling journey is still required.
