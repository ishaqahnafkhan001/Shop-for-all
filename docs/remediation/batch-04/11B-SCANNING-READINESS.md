# 11B · Offline dependency and credential review

**Advisory coverage and independent secret scanning remain unverified.** This was a local, offline review of the working tree and release lockfiles. It did not contact a registry, provider, GitHub or cloud scanning service.

## Dependencies

Node 22.23.5 and npm 11.6.2 were available locally. The workflow selects Node 22 and uses `npm ci` with the four active lockfiles. Each is lockfile format 3. Direct dependency declarations matched their lockfile root. The two additional lockfiles at the repository root and `ecommerce-backend/` contain no package entries and have no paired application manifest. The shared renderer and theme resolve through local package links.

| Project | Direct | Development | Registry entries | Local links | Install-script declarations |
|---|---:|---:|---:|---:|---:|
| Backend | 23 | 0 | 218 | 1 | 1 |
| Admin | 11 | 9 | 260 | 2 | 1 |
| Storefront | 8 | 4 | 438 | 2 | 2 |
| Browser harness | 1 | 0 | 3 | 0 | 1 |

All 919 registry records point to the canonical npm registry over HTTPS and contain SHA-512 integrity metadata. Counts include repeated packages across lockfiles. This check did not retrieve or independently hash tarballs. The five install-script declarations involve `fsevents`, `sharp` and `unrs-resolver`. Check their platform-specific execution in clean CI. The local snapshot includes Express 5.2.1, Mongoose 9.5.0, MongoDB driver 7.1.1, Axios 1.18.1, Multer 2.2.0, Vite 8.0.16, Next.js 16.2.10 and Playwright 1.62.1. Admin React and React DOM resolve to 19.2.5 and storefront resolves both to 19.2.4. This inventory establishes no advisory status.

The review copied only package metadata into a fresh private temporary directory. Each project returned a format 2 report with exit code zero from `npm audit --offline --ignore-scripts --package-lock-only --json`. The installed npm Arborist implementation in `lib/audit-report.js` bypasses advisory retrieval in offline mode. **No advisory check occurred.** Four successful invocations establish command and lockfile readiness only.

## Source triage

The first tracked-file snapshot contained 1,779 paths. The heuristic read 1,123 eligible text files, excluded 656 paths and reported zero unreadable files. It excludes environment files, npm configuration, generated outputs, dependencies, non-text files, symbolic links and files over 4 MiB. It checks common credential prefixes, authenticated connection strings, private key headers and high-entropy credential assignments. It emits only path names and counts for matches. The heuristic has no pattern exclusions for fixture credentials and preserves the nonzero result for review.

| File | Candidates | Local disposition |
|---|---:|---|
| `docs/remediation/batch-03/cod-history-dry-run.json` | 4 | The complete document reproduced exactly from the built-in synthetic discovery fixture. All four matches reproduced as well. |
| `ecommerce-backend/backend/tests/storefront-release-hardening.test.js` | 1 | A synthetic checkout verification proof in a test. |

These five matches provide no observed indication of a live credential. This snapshot excludes untracked files and Git history. It cannot establish absence of other secrets. Gitleaks, TruffleHog, OSV-Scanner, Semgrep, Syft, Grype and Snyk were unavailable on the local executable path.

## Reproduction and gates

From the repository root, run `node scripts/verification/offline-review.cjs` for the tracked-file and lockfile checks. Supply the trusted local npm CLI's absolute `npm-cli.js` path as the sole argument to include the offline command checks. The script uses a private npm cache, disables lifecycle scripts and update checks, and preloads the local-only socket guard. It prints no raw matches or npm diagnostic streams. The focused test `offline-review.test.js` verifies exclusions and synthetic detections. Repeat on the final staged tree because coverage changes as files enter Git.

Before release, obtain a current advisory database and independently maintained secret scanner in an approved environment. Review runtime, development and transitive dependencies, install scripts, build provenance, history and generated artifacts. Keep any affected credentials out of reports, verify revocation and rotation privately, and repeat the scans. Record tool versions, advisory dates, scope and dispositions. Hosted checks and independent review require separate evidence.
