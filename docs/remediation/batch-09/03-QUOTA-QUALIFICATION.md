# EA-28 shared quota qualification

**IN_PROGRESS. Production BLOCKED. Hosted qualification outstanding.** The production client and HTTP middleware now have repeatable transport and failure tests. There was no Redis or Valkey server available locally. The Docker daemon was inactive. No service was started outside the owned test fixture, no operator credentials were used and no persistent database was accessed.

## Findings and changes

The [quota middleware](../../../ecommerce-backend/backend/middlewares/trafficLimit.js) at 96156c3 validated a normalized URL protocol but passed the original string to ioredis 5.11.1. With lazy connection and synthetic credentials, the client options selected TLS for `rediss` and omitted it for `REDISS`. The real TLS test peer refused the latter connection. PING-only readiness could report success when the charge script was forbidden or a passwordless endpoint rejected AUTH. An omitted reply on a still-open connection also prevented recovery in the protocol fixture.

| Condition | Enforcement in this candidate |
| --- | --- |
| Transport | Explicit certificate validation on all quota connections. Use the destination name for TLS server identification on DNS hosts. Require a rediss URL with a password, valid host, optional numeric database and no query or fragment. Keep trust roots outside the application. |
| Authentication and database | One shared connection attempt per process. Explicit AUTH must return OK. Explicit nonzero SELECT must return OK. The client does not rely on best-effort authentication, client metadata or INFO. A connection is unavailable until these checks finish. |
| Optional cache | Reject matching host and port even with a different database number. Reject an identical decoded password in a separately addressed cache URL. This is a configuration check on parseable URLs. Require operator proof for aliases, shared infrastructure, credential separation and eviction policy. |
| Readiness | Keep PING and execute the unchanged atomic charge script on one reserved `sfa:v1:limit:readiness:` key with a one-second window. A denied script or malformed counter fails readiness. The probe creates ephemeral state in normal operation. It does not charge any customer. |
| Request and transport failure | A missing quota service denies requests. No process-local fallback, offline queue or replay of unacknowledged charges. A 1,500 ms command deadline and socket inactivity timeout bound stalled commands. Close or failed authentication invalidates the shared connection. A subsequent request or probe can reconnect after a 500 ms hold. The connection timeout remains 2,500 ms. These are individual settings, not an end-to-end deadline. |

The existing policy windows, class limits and identity hashing remain unchanged. The existing [API](../../../ecommerce-backend/backend/app.js) checks readiness during production startup and on its health and readiness paths. A failed startup still requires supervised replacement. A failed charge returns the existing unavailable error. A charge may already have taken effect when a response is lost. Treat intermittent denials as an operational incident. Never infer an unused allowance from a timeout.

## Local evidence

On 13 December 2026 in Asia/Dhaka, the [test](../../../ecommerce-backend/backend/tests/traffic-limit-tls.test.js) created an in-memory EC key and one-day loopback certificate using OpenSSL 3.5.4. The [child process](../../../ecommerce-backend/backend/tests/helpers/quotaClient.cjs) used a generated password and an isolated CA set under Node 22.23.5. It started only a minimal Express listener on 127.0.0.1. Two independent client processes exercised the production middleware against the same TLS peer. Production credentials and optional-provider services were absent. OpenSSL CLI and the Node TLS CA API are prerequisites for the test. Use a clean locked installation and the same verified Node runtime as CI.

From `ecommerce-backend/backend` in an isolated fixture run

```sh
node --require ../../scripts/verification/local-only.cjs --test tests/traffic-limit-tls.test.js tests/batch8-boundaries.test.js
```

| Case | At 96156c3 | Candidate |
| --- | --- | --- |
| Mixed-case rediss, untrusted peer and invalid credentials | Valid mixed-case connection unavailable | Valid TLS accepted, both negative cases refused |
| Cache endpoint or credential shared | Same endpoint accepted | Both refused before authentication |
| Unprotected server and refused DB | Passwordless server reported ready | Both deny readiness and admission |
| Two clients with a three-request budget | Passed | Three aggregate successes then 429. Another class remained independent. The first class reset at simulated expiry |
| PONG with EVAL denied or malformed result | Denial still reported ready | Unavailable until a valid result |
| Drop or omit response after counting | Recovery failed | Exactly one observed charge per attempted request. No implicit replay. Reauthentication and recovery succeeded. The next charge exhausted the shared budget |

The peer parses actual Redis protocol commands and models the replies, counter state and clock. It does not execute Lua. These tests establish the observed client behavior only. The omitted-reply scenario deliberately withholds a reply while keeping the transport open. It is not a managed failover simulation. The HTTP listener does not exercise deployed ingress or the full API.

### Evidence digests

The disposable checkout included the selected sources from a Git archive of 96156c3, the fixture overlays and the previous locked offline dependency installation. SHA-256 covers LF-normalized UTF-8. The preliminary five-case run covered the same controls before adding the cache-separation case. The final six cases are the only additions to the backend suite. These focused repeats never increase the release total.

| Artifact | Result | SHA-256 |
| --- | --- | --- |
| Preliminary baseline | 1/5 | `23dde4443ecae26eef507f51e505195b8474837292219aad04c11a75971de820` |
| Preliminary correction | 5/5 | `9c9554b345ce49dac7039f81ae43ff09ec9cff584e1eaf4674378e2e39a5be04` |
| Final fixtures against baseline | 1/6 | `3ee297eb41a7f0ff79d77c2b7d21109e69cd4c0badbca2e8bdd4e25536c18ac9` |
| Final fixtures against correction | 6/6 | `1d9b4b65388e1e6ec71870dd1443fb5b5870710318186bc0f582da19fad91531` |
| Combined with previous boundaries | 12/12 | `a75962e7639cfa9ac923d4aafdd896a51ae0867f5ae5db23e28859ac827005e2` |
| trafficLimit.js | Source | `45d31997b16c21efc9828be336f124d9c6cc3287b2caaa68db1e552f5f4f4da2` |
| traffic-limit-tls.test.js | Test | `ebc9055ceb1a7097ff3f226492a7c7f210a9ff2dc7f6b8406220bf0a66510423` |
| quotaClient.cjs | Test child | `f8c9474ebe94f468a22ca41a62d65efc92c970594bdb164c74688c382adcc7c0` |

## Separately authorized qualification

1. Verify a dedicated no-eviction Redis service, trusted certificate chain, network identity, restricted principal, credential rotation and separate cache. Prove the actual engine allows AUTH, the selected database if needed, PING and EVAL with INCR, PTTL and PEXPIRE only on the intended namespace. Verify denial outside scope. Record versioned references, never values.
2. Execute the real script through at least two approved API replicas and the intended proxy. Alternate and race synthetic requests from distinct approved identities. Check exact limits across all classes, HTTP 429, stable window start, single marketing charge and observed expiry. Measure additional readiness traffic and sustained latency.
3. Rehearse wrong trust, credential and ACL revocation, read-only promotion, eviction pressure, delayed response, disconnect, restart and primary failover. Require HTTP 503 on unavailable admission, no ambiguous replay, no lost counter leading to excess admission, and recovery with fresh authenticated connections. Measure denied-request rate and time to recovery.
4. Inspect TTL and counter consistency after command-level errors. A permission failure partway through a script may leave a counter without expiry. A passing sentinel does not prove customer keys are intact. Hold traffic on missing or unexplained counters, persistent keys, privilege drift or unclear identity mapping. Reconcile in an approved synthetic environment and require operator sign-off before any staging or release decision.
