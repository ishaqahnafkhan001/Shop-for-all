# Security and access-control review

## Highest priorities

**CO-01 and PL-10 block release.** Checking ownership on the old document does not protect a changed owner. Recent authentication on a platform action does not establish the necessary capability. Enforce immutable tenant binding and authorize the shared operation regardless of which controller calls it. CO-05 additionally requires settlement proof before authorizing a zero-collection shipment.

The [master register](02-MASTER-ISSUE-REGISTER.md) holds exact locations, evidence, fixes and fixture-based regression specifications. [Endpoint isolation](04-MULTI-TENANCY-AUDIT.md) covers route and object boundaries. This review used local code and offline controls. There were no active attacks, live access attempts, external provider calls or production data checks.

## Authentication lifecycle

| Stage | Observed implementation | Required decision |
|---|---|---|
| Enrollment | Vendor email or phone OTP, account and membership creation, trial and notification records in a transaction. Customer registration can link an existing identity. Password hashing uses bcrypt with cost 10 on reviewed enrollment paths (`controllers/authController.js:399-528,603-716`). | Persist failed OTP counts independently (EA-04), protect verified phone uniqueness (EA-20) and replace owner-managed staff credentials (EA-05). A phone-verified signup is not evidence of mailbox verification. |
| Login | Global account password plus active membership or platform role. Legacy identity migration and different 401, 403 and 409 branches (`controllers/authController.js:754-922`). | Resolve multi-membership UX (EA-06). Standardize externally observable identity failures. Confirm the impact of pre-password suspended-account and legacy ambiguity responses before making an enumeration claim. |
| Sessions | Signed seven-day JWT in host-scoped HttpOnly cookie, production Secure, SameSite None and partitioned. Bearer fallback. Active status and current version checked on normal requests. A fresh signed token is issued on login and successful platform step-up. No separate refresh-token rotation mechanism was identified. | Revoke sessions on recovery and explicitly retire compatibility formats (EA-02, EA-24–25). Test cookie partitioning, fixation resistance, multiple devices and expiry on tenant and custom hosts. |
| Recovery | Password reset uses hashed proofs, audience and shop binding and expiry. Completion updates account and users separately before recording consumption. Logout clears a cookie. | Finish EA-02–03 and EA-07. Revoke all linked sessions on recovery. Require stronger recovery assurance for privileged roles. |
| Authorization | Active principal checks, role allowlists, staff permissions, plan features, dedicated platform permissions, support roles and recent authentication. Platform age defaults to 15 minutes. | Retest PL-10–12, PL-30, EA-01, EA-16, EA-23, CO-19, CO-31–32 and CO-43. Require role-specific serializers and separate grants for sensitive operations. |

## Control assessment

The mapping uses the [OWASP Top 10 for web applications](https://owasp.org/Top10/2025/) and [OWASP API Security Top 10](https://owasp.org/API-Security/editions/2023/en/0x11-t10/) as review categories. It is not a certification. Backend paths in this document are relative to `ecommerce-backend/backend/`.

| Web category | Relevant API categories | Evidence, limit and action |
|---|---|---|
| A01 Access control | API1, API3, API5 | CO-01, PL-10, EA-01 and EA-24. Check object, property and function privileges independently. Validate related IDs, immutable owner and final response fields. |
| A02 Configuration | API8, API9 | EA-09, EA-33, EA-37. Production credentials and broad CORS patterns coexist. The Next proxy removes Origin and can pass cookies. CSRF remains separately enforced. Verify trust proxy depth at the actual ingress. |
| A03 Supply chain | API9, API10 | [Dependency inventory](dependencies.md) shows direct-spec consistency and integrity metadata. An offline tree review cannot establish advisory status or build provenance. Require lockfile advisory and container checks before release. |
| A04 Cryptography | API2, API8 | EA-10 and EA-30. NID uploads request authenticated delivery. Delivery signature generation did not vary with the supplied expiry. Explicit expiration is a separate provider mechanism described in [Cloudinary access control](https://cloudinary.com/documentation/control_access_to_media). Confirm provider policy before issuing any identity links. |
| A05 Injection | API3, API7, API10 | Body key filtering in `app.js:86-115` is a supplement to typed validation. It precedes route matching and multipart parsing. Operator filtering does not restrict ordinary writable fields. Require typed filters and projections for all input formats. No executable NoSQL injection, prototype pollution or arbitrary network or filesystem access was demonstrated. |
| A06 Insecure design | API4, API6 | CO-02–05, CO-39, EA-12, EA-27–28, PL-27. Require authenticated business evidence, finite budgets, coordinated throttling and idempotent external work. |
| A07 Authentication | API2 | EA-02–07, EA-20, EA-23–25 and EA-29. Check OTP failure durability, invite completion, session rotation and recovery limits. |
| A08 Integrity | API6, API10 | Resend signature uses a five-minute tolerance and raw data. Event processing includes recipient correlation and replay records. Confirm interrupted processing and duplicate handling. Billing proof is manual (PL-33). Courier dispatch requires CO-13–14. |
| A09 Logging | API8 | EA-08, PL-19. Redaction by property name leaves raw request URLs. Verify alert routing, audit retention and privacy-sensitive log exclusions in deployment. |
| A10 Exceptional conditions | API4, API10 | EA-15, EA-26, PL-20, PL-26 and PL-31. Reject unsafe states, bound retries and isolate optional providers from startup and business writes. |

## Additional browser, media and AI checks

- The API uses Helmet. Next adds no-sniff, referrer and DNS-prefetch settings (`ecommerce-storefront/next.config.mjs:12-23`). Verify CSP, frame policy and HTTPS headers at final HTML delivery on both hosts. Treat marketing templates, structured metadata, custom links, SVG and merchant content as separate rendering contexts. Inspect encoded output in browser tests. No stored script execution or unsafe redirect was demonstrated.
- The plan redirect helper restricts platform suffixes and relative paths (`ecommerce-storefront/src/lib/storefrontServer.js:58-72`). Keep the backend target explicit. Validate allowed hosts during redirect chains, use bounded media reads and restrict outbound integration destinations. Local storage and folder names alone provide no server access control.
- `config/cloudinary.js:88-155` checks raster signatures, video boxes and product image decoding. Support and identity uploads have different filters. The support storage constructor lacks the product buffer validator. EA-10–12 and EA-27 require private delivery, content validation, aggregate limits, preauthorization, cleanup and expiry tests. Verify legacy URLs and provider retention under a separately approved review.
- See [AI and integration analysis](platform-review.md#ai-integration) for provider key boundaries, strict JSON responses, search grounding, image validation, retention, accounting and cost limits. Treat generated text and retrieved material as untrusted suggestions. Provider and database failures must not approve charges or block basic checkout.
- Local environment values were not inspected or printed. The reviewed configuration uses environment references and some development or fallback secrets. This assessment does not certify clean Git history or deployed secrets. Run approved credential inventory and rotation checks separately. Keep keys segregated and avoid returning provider exceptions to browsers.
