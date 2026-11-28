# ByteVault Media — Review 1 Rubric Audit & Technical Overview

_Audit date: 2026-11-28 · Branch: `review2-final` · Scope: `backend/` (15 Maven modules), `frontend/customer-portal`, repo history_

---

## 1. Executive summary

| # | Rubric criterion | Estimated band (before fixes) | Estimated band (after fixes in this audit) | What still blocks 10/10 |
|---|---|---|---|---|
| 1 | Microservices Design & Service Discovery | 8 | 8 → 9 | No circuit breaker / Feign fallbacks; config-server built but unused; 4 "physical" services registered but not routed |
| 2 | REST API Development & HTTP Methods | 8 | 9 | Some `POST` creates return `200` instead of `201`; payment/fulfillment return raw entities/maps instead of the `ApiResponse` envelope |
| 3 | Security Implementation | 8 (with real holes) | 9–10 | Fallback default JWT/gateway secrets in YAML; rotate the DB password that is in git history |
| 4 | Database Integration & CRUD | 9–10 | 9–10 | `ddl-auto: update` instead of Flyway migrations; little pagination |
| 5 | Team Coordination & Code Management | **4–6** | 4–6 (not fixable in code) | 41 of 43 commits are by one author |

**Bottom line:** the technical side (criteria 1–4) is solidly in the 8–10 band. The audit found and fixed **6 real bugs (4 of them security issues)**. The biggest risk to your marks is **criterion 5**: the git history shows almost all work came from one person.

---

## 2. Bugs found and fixed

| # | Severity | Area | Bug | Fix |
|---|---|---|---|---|
| B1 | **Critical** | `common-library` · `DownstreamSecurityFilter` | The gateway-secret check was skipped for any request whose `Referer`/`Origin` header (client-controlled) or URI *contained* `swagger`/`api-docs`. A direct caller could send `Referer: swagger` and reach `permitAll` routes on any service port without going through the gateway, e.g. identity's `/api/v1/users/internal/**` (protected only by this check) and the whole inventory/shipping/warehouse APIs. | Removed the header-based and substring bypasses; only exact path prefixes (`/swagger-ui`, `/v3/api-docs`, `/actuator`, `/api/v1/auth/`, signed asset download) skip the check. The secret is compared in constant time. Swagger "Try it out" still works through the gateway at `:8080/swagger-ui.html`, which injects the secret. |
| B2 | **Critical** | `api-gateway` · `JwtGatewayFilter` | `GET /api/v1/products/{id}/download-url` is a service-to-service endpoint (fulfillment-service calls it after checking entitlements). It was reachable through the gateway by **any logged-in user**, who could mint a signed download link for a product they never bought. | The gateway now blocks it at the edge, like `/internal/**`. Fulfillment still calls it directly through Eureka, and customers use the entitlement-checked `/api/v1/downloads/{productId}`. |
| B3 | **High** | `payment-service` · `PaymentController.verify` | `verify` overwrote the transaction amount with the client-supplied `amount`, and that value is what order-service checks against the order total. A customer could create a ₹1 Razorpay order, pay ₹1, then verify claiming the full total, and the order would be marked `PAID`. | The amount recorded at `create-order` (the amount the Razorpay order was actually created for) is now authoritative. A client value is used only when nothing was recorded. |
| B4 | **High** | `api-gateway` · CORS preflight | The `OPTIONS` short-circuit echoed back **any** `Origin` with `Access-Control-Allow-Credentials: true`, which defeated the `localhost`-only CORS policy configured in YAML and `SecurityConfig`. | Origins are validated against `^https?://(localhost\|127.0.0.1)(:port)?$`. Disallowed origins get `403` with nothing reflected, and `Vary: Origin` is added. |
| B5 | Medium | `common-library` · `GlobalExceptionHandler` | Malformed JSON, a bad UUID in the path, a missing parameter or header, the wrong HTTP method, an unknown route, a unique-key violation, or a Feign downstream failure all fell through to **500**. Class-level validation errors crashed with `ClassCastException` (`(FieldError) error`). Every 500 also leaked the raw exception message (SQL, internals) to clients. | Added handlers that return the right status: 400 (unreadable body, type mismatch, missing input, constraint violation), 404 (`NoResourceFoundException`), 405, 415, 409 (`DataIntegrityViolationException`), 502/503 (`FeignException`), and the original status for `ResponseStatusException`. Validation errors are handled safely, and 500s now return a generic message with the correlation ID. |
| B6 | Medium | `payment-service` DTOs | `create-order`/`verify` had no `@Valid` or constraints. A null amount caused an NPE (`request.getAmount().multiply(...)`), which surfaced as a 500. | `@NotNull @DecimalMin("1.00")` on amount (Razorpay's minimum), ISO-currency and receipt length checks, `@NotBlank razorpayOrderId`, and `@Valid` on both endpoints. |
| B7 | **High (hygiene)** | 10 × `application.yml`, `run-all-services.ps1`, `audit-databases.ps1` | The real PostgreSQL password was hardcoded as the default value, in uncommitted config changes and in the already-committed `audit-databases.ps1`. | Defaults restored to empty (`${DB_PASSWORD:}`), and both scripts now load `.env` (which is git-ignored). **You still need to change this password**, because it is already in git history. |
| B8 | Medium (build) | `backend/pom.xml` | The Surefire `-javaagent` path was hardcoded to `C:/Users/ROHITV~1/...`, so tests fail on any teammate's machine or in CI. | Uses `${settings.localRepository}` plus a `byte-buddy.version` property, quoted so paths with spaces work. |
| B9 | Low (config) | All services | The Eureka URL was hardcoded to `localhost` in every service. | Now `${EUREKA_SERVER_URL:http://localhost:8761/eureka/}`, the same variable config-server already used. |

Regression tests were added in `api-gateway/src/test/.../GatewayEdgeHardeningTest.java` (CORS allow/deny, origin matcher, download-url edge block).

### Reviewed and found correct (no change needed)
- Order totals are computed **server-side** from product-service prices; the client never sets them.
- `mark-paid` is idempotent, rejects `CANCELLED`/`REFUNDED` orders, and compares the amount to the authoritative total.
- The Razorpay payment signature (`order_id|payment_id`) and the webhook signature use HMAC-SHA256 with constant-time comparison.
- The gateway strips client-supplied `X-User-*` and `X-Gateway-Secret` headers before injecting verified ones, so headers can't be spoofed.
- The uncommitted `CartService.updateQuantity` change (upsert when the cart or item doesn't exist) is sound.

---

## 3. Rubric-by-rubric evidence

### 3.1 Microservices Design & Service Discovery
**Present**
- `discovery-server` is a Eureka Server (`@EnableEurekaServer`, `:8761`, self-registration off).
- 13 Eureka clients (`@EnableDiscoveryClient`) for the gateway, config-server and all domain services.
- The gateway routes with `lb://<service-id>`, so it load-balances across instances. `product-service` runs 2 instances (8084 and 8085), with LB evidence in the repo.
- Inter-service calls go through OpenFeign by service name (e.g. `@FeignClient(name = "product-service")`), with `CommonFeignConfig` propagating the correlation ID and gateway secret.
- Reliability: transactional outbox (`OutboxPublisherService`, scheduled retries with capped backoff), `PaymentOrderReconciler` for payment→order sync retries, and `OrderExpiryService`.
- Bounded contexts: identity, product/catalog, cart, order, payment, fulfillment (entitlements), notification, plus physical-commerce services (inventory, shipping, warehouse, support) behind a digital-only feature flag.

**Gaps to reach 10**
1. No circuit breaker. Add `spring-cloud-starter-circuitbreaker-resilience4j` and `@FeignClient(fallbackFactory=…)` on the order→product and payment→order clients. The rubric's "robust error handling" maps directly to this.
2. `config-server` exists with per-service YAML in `config/`, but **no service imports it** (no `spring.config.import=configserver:`). Either wire it in or remove it, so you aren't asked about dead infrastructure.
3. `inventory`, `shipping`, `warehouse` and `support` services register with Eureka but have no gateway routes. Say clearly that they are disabled by the digital-only policy.
4. `backend/docker/docker-compose.yml` is stale: it has `postgres-auth`/`postgres-user` databases and no app containers.

### 3.2 REST API Development & HTTP Methods
**Present:** ~80 endpoints using GET/POST/PUT/PATCH/DELETE, versioned under `/api/v1`. There is a standard `ApiResponse` envelope with `success`, `message`, `data`, `errors` and `status`. Request DTOs use Jakarta Bean Validation with `@Valid`. A global `@RestControllerAdvice` maps errors to statuses (now complete, see B5). OpenAPI docs are aggregated at the gateway (`/swagger-ui.html`).

| Service | GET | POST | PUT | PATCH | DELETE |
|---|---|---|---|---|---|
| identity | 9 | 12 | 2 | – | 1 |
| product/category | 10 | 10 | 3 | 1 | 2 |
| cart | 1 | 2 | 1 | – | 2 |
| order | 5 | 4 | (PUT/PATCH status) | ✓ | – |
| payment | 4 | 4 | – | – | – |
| fulfillment | 2 | 3 | – | – | – |
| notification | – | 4 | – | – | – |

**Gaps to reach 10**
1. `POST /auth/register`, `POST /orders` and `POST /cart/items` return `200`. Idiomatic REST is `201 Created` with a `Location` header. This was **left unchanged on purpose**: `full-system-test-runner.js` and the recorded evidence assert `200`. If you change it, update those scripts in the same commit.
2. `PaymentController` and `FulfillmentController` return JPA entities and `Map`s directly, not the `ApiResponse` envelope. Wrap them in DTOs plus `ApiResponse`.
3. Only 2 places use `Pageable`. Add pagination to the admin list endpoints (`/orders/admin`, `/payments/admin/all`, `/products/admin/all`).

### 3.3 Security Implementation
**Present**
- **Authentication:** identity-service issues HS256 JWTs (15-minute access token, 7-day refresh token persisted in DB with a nightly cleanup job), passwords are hashed with BCrypt (cost 12), and there is email verification, password reset and OAuth login.
- **Edge validation:** `JwtGatewayFilter` checks signature and expiry, separates public from protected routes, propagates verified `X-User-Id`, `X-User-Roles` and `X-User-Email` headers, strips spoofed headers, blocks `/internal/**` (and now `download-url`), and rate-limits per IP and route class.
- **Zero-trust downstream:** each service's `DownstreamSecurityFilter` requires the gateway's `X-Gateway-Secret` (bypass fixed in B1) and builds a Spring Security context from the headers. The session policy is `STATELESS`.
- **Authorization:** roles are CUSTOMER, VENDOR and ADMIN. There are ~50 `@PreAuthorize` rules plus URL rules, and ownership checks (IDOR guards) on orders, payments and vendor earnings.
- **CORS:** a localhost-only allow-list at the gateway (enforcement fixed in B4); downstream CORS is disabled.
- **Other controls:** HMAC-SHA256 signed, expiring download URLs; Razorpay payment and webhook signatures; an OWASP HTML sanitizer; an encrypted-at-rest JPA converter (`SensitiveDataEncryptionConverter`).

**Gaps to reach 10**
1. Remove the fallback secrets from YAML (`JWT_SECRET:default_super_secure…`, `GATEWAY_SECRET:platform_default…`) and fail fast at startup if they are missing. As things stand, a forgotten `.env` means production would run with a publicly known signing key.
2. Change the PostgreSQL password, because it is in git history (B7).
3. `/api/v1/payments/webhook` sits behind the JWT gateway, so Razorpay could never call it. Make it public at the gateway, since it is already HMAC-verified.

### 3.4 Database Integration & CRUD
**Present**
- Database per service on PostgreSQL (`identity_db`, `product_db`, `cart_db`, `order_db`, `payment_db`, `fulfillment_db`, …).
- 32 `@Entity` classes and 30 Spring Data JPA repositories with derived queries and 11 `@Query` methods.
- Relationships: `@OneToMany`/`@ManyToOne` (LAZY) for Cart→CartItem, Order→OrderItem, Category self-hierarchy, UserProfile→UserAddress and Ticket→Message, using cascade and `orphanRemoval`.
- A shared `BaseAuditableEntity` for auditing.
- `@Transactional` service boundaries in 23 files. The order status change and the outbox insert commit in one local transaction (transactional outbox).
- H2 is used for tests.

**Gaps:** `ddl-auto: update` should be replaced by Flyway migrations, and there is little pagination (see 3.2).

### 3.5 Team Coordination & Code Management
`git shortlog -sn --all`:

```
41  Rohith-vijay
 1  Chandini           (afa11c6 "Add user service")
 1  RamyaMetla2006     (d89ceec "Add Product Service implementation")
```

There are branches (`main`, `review2-final`, `rohith`, `chandini`, `ramya-dev`, `ramya-product-service`, `frontend-deploy`) and conventional-commit messages. But one person wrote ~95% of the commits. Evaluators look at `git shortlog` and GitHub's contributor graph, so as it stands this scores **4–6** ("irregular commits with minimal individual contributions").

**What will actually move this mark (process, not code):**
- Each member owns a service or feature (as in `MEMBER_1_GIT_SCOPE.md`) and pushes their own commits to their own branch.
- Merge through **pull requests** that a teammate reviews. PR history is the "conflict resolution & branch management" evidence the rubric asks for.
- Track tasks with GitHub Issues or Projects, assigned per member, and link PRs to them.
- Don't rewrite history to fake authorship. Evaluators can tell, and it is an academic-integrity risk.

---

## 4. Technical overview

### 4.1 Architecture

```
React 19 + Vite + MUI (customer-portal :5173)
              │  HTTPS/HTTP + JWT (Bearer / cookie)
              ▼
┌──────────────────────── API Gateway :8080 (Spring Cloud Gateway, WebFlux) ───────────────────────┐
│ JwtGatewayFilter: CORS preflight · rate limit · /internal + download-url block · JWT verify ·    │
│ strip spoofed headers · inject X-User-Id/Roles/Email + X-Gateway-Secret + X-Correlation-ID       │
│ Aggregated Swagger UI  ·  routes lb://<service> (Eureka client-side load balancing)              │
└──────────────────────────────────────────────────────────────────────────────────────────────────┘
              │                                   ▲ registry
              ▼                                   │
   identity :8081   product :8084 (+2nd instance :8085)   cart :8086   order :8087   payment :8091
   fulfillment :8088   notification :8090   [inventory :8085 / shipping :8089 / warehouse :8092 / support :8093 – disabled]
              │  OpenFeign by service name (via Eureka)     Eureka discovery-server :8761
              ▼
   PostgreSQL — one database per service          config-server :8888 (present, not yet consumed)
```

### 4.2 Module map

| Module | Responsibility | Key tech |
|---|---|---|
| `common-library` | Shared security filter/config, `ApiResponse`, global exception handler, Feign correlation interceptor, HTML sanitizer, encryption converter, base audit entity | Spring Security, OpenFeign, Bean Validation |
| `discovery-server` | Service registry | Eureka Server |
| `config-server` | Central config (YAML per service) | Spring Cloud Config |
| `api-gateway` | Edge routing, JWT validation, CORS, rate limiting, Swagger aggregation | Spring Cloud Gateway (reactive), JJWT 0.11.5 |
| `identity-service` | Register/login/refresh/logout, OAuth, email verification, password reset, profiles, addresses, vendor onboarding and approval | Spring Security, BCrypt, JWT, JavaMail |
| `product-service` | Catalog, categories, vendor publishing, admin moderation and takedown, Excel bulk import, asset upload, signed downloads | JPA, Apache POI, Cloudinary/MinIO/local storage, HMAC |
| `cart-service` | Per-user cart, digital qty = 1 rule, product validation | JPA, Feign→product |
| `order-service` | Order creation (server-side pricing), lifecycle, cancellation, expiry, vendor sales, transactional outbox → fulfillment | JPA, `@Scheduled`, Feign |
| `payment-service` | Razorpay order and verify, sandbox simulator (flag-gated), webhook, refunds, 90/10 vendor ledger, order-sync reconciler | Razorpay SDK, HMAC-SHA256 |
| `fulfillment-service` | Entitlements, revocation on refund, entitlement-checked download links | JPA, Feign→product |
| `notification-service` | Transactional emails (verification, reset, order confirmation, entitlement ready) | JavaMail |
| `inventory` / `shipping` / `warehouse` / `support` | Physical-commerce and support domains, disabled by `PHYSICAL_PRODUCTS_ENABLED=false` | JPA |

### 4.3 Core purchase flow
1. `POST /api/v1/cart/items` → cart-service checks the product through product-service (Feign).
2. `POST /api/v1/orders` → order-service re-prices each item from product-service and saves the order as `PENDING`.
3. `POST /api/v1/payments/create-order` → a Razorpay order is created (or simulated) and a `PENDING` transaction is recorded with the authoritative amount.
4. `POST /api/v1/payments/verify` → the HMAC signature is checked and the transaction set to `SUCCESS`. `PaymentOrderSyncService` then calls `order-service /internal/{id}/mark-paid`, which checks the amount, sets the order to `PAID` and writes an outbox event in the same transaction. Vendor ledger rows are then written (90% vendor, 10% platform).
5. `OutboxPublisherService` (scheduled, with retry and backoff) calls `fulfillment /internal/fulfill`, which creates entitlements and triggers a notification email.
6. `GET /api/v1/downloads/{productId}` → fulfillment checks the entitlement, gets a signed URL from product-service (internal call), and the client streams the file from `/api/v1/products/assets/download?…&signature=` (HMAC plus expiry).
7. A refund (`POST /payments/refund`, admin only) triggers `order /internal/{id}/refund-cancel`, which revokes entitlements and reverses the ledger.

### 4.4 Cross-cutting concerns
- **Observability:** an `X-Correlation-ID` is generated at the gateway, propagated through Feign and MDC, and printed in every service's log pattern.
- **Configuration:** env-driven (`.env` loaded by `start-active-stack.js` and `tools/start-service.ps1`). Ports, DB URLs, secrets and now the Eureka URL are all overridable.
- **Testing:** unit, integration (H2) and WireMock consumer-contract tests (cart→product, order→fulfillment, payment→order), plus Node E2E runners at the repo root.

### 4.5 Tech stack
Java 21 · Spring Boot 3.3.2 · Spring Cloud 2023.0.3 (Gateway, Netflix Eureka, OpenFeign, Config) · Spring Security 6 · JJWT 0.11.5 · Spring Data JPA / Hibernate · PostgreSQL 13+ (H2 for tests) · Lombok · MapStruct · springdoc-openapi · Razorpay · Cloudinary / MinIO · Apache POI · JUnit 5 / Mockito / WireMock · React 19 · Vite · MUI · React Router 7.

---

## 5. Prioritised next steps
1. **Change the PostgreSQL password** (it is in git history) and confirm `.env` holds the new one.
2. Team process: have every member make real feature commits through PRs before the review (criterion 5).
3. Add a Resilience4j circuit breaker with Feign fallbacks (criterion 1 → 10).
4. Either wire up config-server or remove it.
5. Return `201` from create endpoints and wrap payment/fulfillment responses in `ApiResponse` (update the E2E scripts too).
6. Fail fast at startup when `JWT_SECRET` or `GATEWAY_SECRET` are missing.
7. Move to Flyway migrations.

## 6. Verification of this audit's changes
`mvn -B test -fae` (from `backend/`, 2026-11-28): **BUILD SUCCESS, all 15 modules, 337 tests, 0 failures, 0 errors, 0 skipped.** This includes the WireMock contract tests and the 4 new `GatewayEdgeHardeningTest` cases. The full log is in `logs/claude-audit-test.log`.

**Not verified here:** the live stack (Eureka + gateway + PostgreSQL) was not started during this audit. Run `node start-active-stack.js` and your E2E runner (`full-system-test-runner.js`) once before the review to re-confirm the end-to-end flows against these changes.
