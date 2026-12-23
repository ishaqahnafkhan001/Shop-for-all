# Storefront client quotas

**Production remains blocked pending a hosted ingress and quota test.** This change applies to the storefront browser route `/api/*`. The storefront server’s own page reads and direct API traffic retain their existing transport identity. Measure those separately. All quota sizes, windows, OTP identifiers, IPv6 grouping and shared Redis requirements stay in force.

## Before enabling

Leave `SFA_STOREFRONT_EDGE_SECRET` unset unless a trusted HTTPS ingress can attest to each shopper’s address. With no setting and no edge headers, the existing v2 proxy protocol continues to charge the storefront egress IP. A shared egress can pool the budgets of unrelated shoppers. Setting the secret alone will deny browser API traffic.

1. Verify the edge obtains the client address from its trusted connection metadata. Strip all incoming `x-sfa-edge-*` and `x-storefront-*` headers and prevent public access to the Next origin. Do not accept caller-supplied forwarding chains. Require authenticated, encrypted transport between services, synchronized clocks and private logs with these headers redacted.
2. Provision a dedicated random 32-byte secret encoded as 64 lowercase hex characters at the ingress and Next server runtime only. Use that text as the UTF-8 HMAC key. Keep it independent from `STOREFRONT_PROXY_SECRET`, which stays on Next and the API. Keep both out of browser settings.
3. On every allowed browser API request, have the edge send `x-sfa-edge-ip` with a single IPv4 or IPv6 address without a zone, `x-sfa-edge-timestamp` with Unix milliseconds as a 13-digit string, and `x-sfa-edge-signature` with lowercase hex HMAC-SHA256 over the UTF-8 bytes of the following JSON string. Use the lowercased Host including any port, uppercase method and exact URL path and query received by Next.

   ```js
   JSON.stringify(['sfa-edge-v1', host, timestamp, method, url.pathname + url.search, ip])
   ```

4. Qualify the API first, then activate the edge and Next settings together on a drained staging route. Next rejects missing, invalid or stale proofs outside a 60-second clock window. It signs the outgoing identity, host, timestamp, method and API path with the existing server proxy key. The API rejects unsigned or altered client addresses. The transport identity and tenant checks remain independent. These signatures establish attribution only. Keep existing authentication, CSRF, idempotency and replay protections.

## Acceptance and rollback

Use distinct controlled client IPs through one storefront egress, alternating two API replicas. Verify separate quotas, shared counters for repeated calls from one client, 429 at the existing thresholds, window recovery and 503 on quota-store failure. Include public plans, analytics, guest orders, OTP, account and tracking paths. Verify tampering fails before quota charging. Check trusted TLS probes, tenant isolation and sustained browser traffic including page reads. Record aggregate counts without credentials, customer data or raw IPs.

If evidence is missing or quotas pool unexpectedly, stop the rollout. To restore the previous behavior, drain the route and remove both the edge headers and Next setting together. Retain the API and storefront signing key, trusted proxy policy and shared counters. Repeat qualification before reopening.
