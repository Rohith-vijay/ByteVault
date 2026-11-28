# ByteVault Media — Technical Guide & Viva Preparation

> Written from the **actual code on branch `review2-final`** (including the uncommitted working-tree changes as of 28 Nov 2026), not just the older docs. Where the older docs disagree with the code, section 12 lists it. **Read section 12 before the review.**

---

## 1. One-paragraph pitch (say this first)

ByteVault Media is a **multi-vendor digital marketplace** for selling eBooks, SDKs, templates and other downloadable files. Vendors register, an admin approves them, they publish products, customers buy them, and the buyer gets a **license (entitlement)** plus a **time-limited signed download link**. Each sale is split **90% to the vendor and 10% to the platform** in a ledger. It is built as **Spring Boot 3 microservices**: one API Gateway, a Eureka service registry, 7 business services, each with its **own PostgreSQL database**, and a **React + Vite** frontend. Services call each other over REST using **OpenFeign**. Reliability comes from the **Transactional Outbox pattern** and scheduled reconcilers. We don't use a message broker.

---

## 2. Technology stack

| Layer | Technology | Why |
|---|---|---|
| Language / runtime | **Java 21** (LTS) | Records, pattern matching (`instanceof X x`), switch expressions are used in code |
| Framework | **Spring Boot 3.3.2**, **Spring Cloud 2023.0.3** | Industry standard for microservices; auto-config, actuator |
| Gateway | **Spring Cloud Gateway** (reactive, Netty/WebFlux) | Non-blocking edge proxy; route predicates; `lb://` load balancing |
| Service discovery | **Netflix Eureka** | Services register by name; no hard-coded IPs |
| Inter-service calls | **OpenFeign** + Spring Cloud LoadBalancer | Declarative REST clients (interface + annotations) |
| Persistence | **Spring Data JPA / Hibernate**, **PostgreSQL** (6 DBs) | ACID transactions; outbox needs same-DB atomicity |
| Security | **Spring Security**, **JJWT** (HS256), **BCrypt (cost 12)** | Stateless auth; strong password hashing |
| Crypto | **HMAC-SHA256** (download links, Razorpay signatures), **AES-GCM** (`SensitiveDataEncryptionConverter`) | Tamper-proof links; field-level encryption |
| Payments | **Razorpay** SDK (+ sandbox simulator for demo) | Indian payment gateway; signature-based verification |
| Storage | **MinIO** (S3-compatible) with **local-disk fallback** (`temp-assets/`) | Product file storage |
| Media | Cloudinary (images), Apache POI (Excel bulk import) | Product images; admin bulk import |
| API docs | **springdoc-openapi** — Swagger UI aggregated at the gateway | One Swagger UI for all services |
| Build | **Maven multi-module** (parent `backend/pom.xml`) | Single reactor build of all modules |
| Testing | JUnit 5, Mockito, Spring Boot Test, H2 (test DB), contract tests | Unit + slice + contract tests |
| Frontend | **React 19**, **Vite**, **MUI**, React Router 7, Framer Motion | SPA on port 5173 |
| Ops scripts | Node.js supervisor (`start-active-stack.js`), PowerShell scripts | Start 10 JVMs with auto-restart |

---

## 3. Architecture

### 3.1 Big picture

```
Browser (React SPA :5173)  ── Vite proxy /api ──►  API Gateway :8080
                                                     │  JwtGatewayFilter (JWT, CORS, rate limit,
                                                     │  strip spoofed headers, inject X-Gateway-Secret)
                                                     │  routes lb://<service-name> via Eureka
             ┌──────────────┬──────────────┬─────────┼──────────┬───────────────┬───────────────┐
        identity :8081  product :8084/:8085  cart :8086  order :8087  payment :8091  fulfillment :8088  notification :8090
        identity_db     product_db           cart_db     order_db     payment_db     fulfillment_db     (no DB)
                                    Eureka discovery server :8761 (all register here)
```

**Active runtime = 10 JVM processes:** Eureka + Gateway + 7 services + a 2nd product-service instance (load-balancing demo).

**Dormant modules** (still in the Maven reactor so they compile and their tests run, but not started): `config-server`, `inventory-service`, `shipping-service`, `warehouse-service`, `support-service`. They were for physical goods; the current release is digital only (`app.physical-products.enabled=false`).

### 3.2 Architectural style and principles

- **Microservices + Domain-Driven Design:** each service is one *bounded context* (Identity, Catalog, Cart, Order, Payment, Fulfillment, Notification).
- **Database-per-service:** 6 separate PostgreSQL databases. No service reads another's tables. Cross-service data comes over REST (Feign). Example: order-service stores a *copy* of product name/price/vendorId in `order_items` at order time (snapshot), so later price changes don't affect old orders.
- **API Gateway pattern:** single entry point; cross-cutting concerns (auth, CORS, rate limit, correlation ID) live at the edge.
- **Zero-trust downstream:** services reject calls that don't carry the gateway's shared secret.
- **Synchronous REST + Outbox instead of a message broker:** RabbitMQ and Redis were removed (see Q&A).
- **Layered code inside each service:** `controller → service → repository → entity`, plus `dto`, `client` (Feign), `config`, `security`.

### 3.3 Module layout

```
backend/
  pom.xml                 parent POM: Java 21, Boot 3.3.2, Cloud 2023.0.3, lists 15 modules
  common-library/         shared JAR used by every service
  discovery-server/       Eureka
  api-gateway/            Spring Cloud Gateway
  identity-service/  product-service/  cart-service/  order-service/
  payment-service/   fulfillment-service/  notification-service/
  config-server/ inventory-/ shipping-/ warehouse-/ support-service/   (dormant)
frontend/customer-portal/ React app (customer, vendor and admin dashboards)
```

**common-library contains:**
- `ApiResponse` + `ApiResponseAdvice`: wraps every JSON response in one envelope `{success, message, data, status}`. It skips binary responses (`Resource`, `byte[]`), and it reports the real HTTP status.
- `GlobalExceptionHandler` (`@RestControllerAdvice`): maps exceptions to HTTP codes. Validation → 400, `AccessDenied` → 403, not found → 404, `DataIntegrityViolation` → 409, `FeignException` → 502/503. Unknown errors → 500 with the **correlation ID** only, never the internal message.
- `DownstreamSecurityFilter`: checks the `X-Gateway-Secret` header using a **constant-time comparison** (`MessageDigest.isEqual`).
- `CorrelationIdFilter`, `FeignCorrelationInterceptor`, `CorrelationIdUtil`: put `X-Correlation-ID` into SLF4J **MDC** and forward it on Feign calls, so one request can be traced across all service logs (log pattern `[%X{correlationId}]`).
- `SensitiveDataEncryptionConverter`: JPA `AttributeConverter` using **AES/GCM/NoPadding** for field-level encryption.
- `HtmlSanitizer` (XSS input cleaning), `BaseAuditableEntity` (createdAt/updatedAt), shared DTOs, `NotificationClient`.

---

## 4. Services in detail

### 4.1 Discovery Server (Eureka) — :8761
`@EnableEurekaServer`. Every service registers with `instance-id = hostname:app-name:port`, so two product-service instances show up as separate entries. Clients send heartbeats (default every 30s); an instance is evicted if heartbeats stop.

### 4.2 API Gateway — :8080
Reactive Spring Cloud Gateway. Config: `api-gateway/src/main/resources/application.properties`.

**Routes** (all use `lb://` = resolve through Eureka + round-robin load balancer):

| Path | Service |
|---|---|
| `/api/v1/auth/**`, `/api/v1/users/**`, `/api/v1/admin/vendors/**` | identity-service |
| `/api/v1/products/**`, `/api/v1/categories/**` | product-service |
| `/api/v1/cart/**` | cart-service |
| `/api/v1/orders/**` | order-service |
| `/api/v1/payments/**` | payment-service |
| `/api/v1/fulfillment(s)/**`, `/api/v1/downloads/**`, `/api/v1/entitlements/**` | fulfillment-service |
| `/api/v1/notifications/**` | notification-service |
| `/v3/api-docs/<service>` → `SetPath=/v3/api-docs` | each service's OpenAPI JSON (feeds the aggregated Swagger UI) |

**`JwtGatewayFilter`** (a `WebFilter` with order `-1`, so it runs before routing) does, in order:
1. **CORS preflight:** answers `OPTIONS` itself. Only `localhost`/`127.0.0.1` origins are allowed (regex). Others get 403. It never reflects arbitrary origins.
2. **Correlation ID:** generates or forwards `X-Correlation-ID`.
3. **Header-spoofing protection:** strips any client-sent `X-User-Id` / `X-User-Roles`.
4. **Injects `X-Gateway-Secret`** for downstream services.
5. **Rate limiting:** in-memory fixed 60-second window per client key (default 5000 requests/min, `app.rate-limit.requests-per-minute`). Returns 429.
6. **Blocks internal routes:** any path containing `/internal/`, and `/api/v1/products/{id}/download-url`, gets 403 from outside. Only services may call these.
7. **Public paths:** `/api/v1/auth/**`, Swagger, actuator, and `GET` on products/categories need no token. If a public path carries an expired or invalid token, the request continues anonymously instead of failing.
8. **JWT check:** parses the `Bearer` token with the HS256 secret. It rejects an expired or invalid token with 401. Then it reads the claims `id`, `role`, `sub` (email) and injects `X-User-Id`, `X-User-Roles`, `X-User-Email`.

HTTPS: a PKCS12 keystore is configured (`server.ssl.enabled=${SSL_ENABLED:false}`), off by default for local runs.

### 4.3 Identity Service — :8081, `identity_db`
- **Entities:** `AuthCredentials` (email, BCrypt hash, role), `UserProfile`, `UserAddress`, `VendorProfile`, `RefreshToken`, `PasswordResetToken`, `VerificationToken`.
- **Roles:** `CUSTOMER`, `VENDOR`, `ADMIN`.
- **Endpoints:** `/api/v1/auth/register|login|refresh|logout|forgot-password|reset-password|verify|oauth`; `/api/v1/users/me` (+ addresses, vendor-profile); `/api/v1/admin/vendors` (list, pending, approve, reject, suspend, reactivate); `/api/v1/users/internal/vendors/{userId}/status` (used by product-service).
- **JWT (`JwtService`):** HS256, subject = email, claims `id` and `role`. Access token lifetime is **15 minutes** (`app.jwt.expiration=900000`).
- **Refresh tokens (`RefreshTokenService`):** opaque tokens stored in the DB, valid **7 days** (`604800000 ms`). They use **rotation with token families**: each refresh issues a new token in the same family and revokes the old one. If a **revoked token is reused**, that signals theft, so the **whole family is revoked** ("SECURITY ALERT" log).
- **Logout:** revokes the refresh token. The access token is stateless and simply expires within 15 minutes.
- **Password hashing:** `BCryptPasswordEncoder(12)`.
- **Vendor state machine (`VendorStatus.canTransitionTo`):** `PENDING → APPROVED | REJECTED`, `APPROVED ↔ SUSPENDED`, `REJECTED → PENDING` (re-apply).
- **OAuth:** disabled by default (`app.oauth.enabled=false`). Unverified ID tokens are rejected.
- `DataSeeder` creates demo accounts (admin, two vendors, customer).

### 4.4 Product Service — :8084 and :8085, `product_db`
- **Entities:** `Product` (name, price, sku, `ProductType` DIGITAL/PHYSICAL, `ProductStatus`, vendorId, storage key), `Category` (category-service was merged in here).
- **Controllers:** `ProductController` (public catalog + `/assets/download`), `VendorProductController` (`/products/vendor/**`: my-products, create, update, publish, deactivate), `AdminProductController` (takedown, reactivate, Excel import preview/confirm, upload assets, `/{id}/download-url` — internal), `CategoryController`.
- **Vendor write gate (`VendorAuthorizationService`):** before a vendor creates or edits a product, it calls identity-service over Feign to confirm the vendor is `APPROVED`. Results are cached **60s if approved, 2s if not approved**, so a newly approved vendor can act almost immediately, and catalog reads don't cause N+1 Feign calls.
- **Digital-only policy:** `app.physical-products.enabled=false` blocks physical products.
- **Signed download links (`MinioStorageService`):**
  - `signature = HMAC-SHA256(key + ":" + expiresAtMillis, signingSecret)` → URL `/api/v1/products/assets/download?key=…&expires=…&signature=…`
  - Validation: reject if expired, recompute the HMAC, and compare in **constant time**.
  - If MinIO is configured it uses MinIO presigned URLs; otherwise it falls back to local files in `temp-assets/`.
  - Current expiry in code: **15 minutes** (`ProductService` calls `generatePresignedUrl(storageKey, 15)`).
- **Load balancing:** two instances register with Eureka. The gateway's `lb://product-service` round-robins between them (the instance port is logged so you can show both being hit).

### 4.5 Cart Service — :8086, `cart_db`
- Tables `carts` and `cart_items` (moved from Redis to PostgreSQL).
- Endpoints: `GET /api/v1/cart`, `POST /items`, `PUT /items/{productId}`, `DELETE /items/{productId}`, `DELETE` (clear).
- Validates products through product-service (Feign). **Digital items have max quantity 1.** There is a max-quantity limit for others.
- `PUT` on an item not yet in the cart (or with no cart yet) now adds it (upsert). Quantity 0 removes it.
- The user comes from the trusted `X-User-Id` header, so a user can only touch their own cart.

### 4.6 Order Service — :8087, `order_db`
- **Entities:** `Order`, `OrderItem` (price/vendor snapshot), `OutboxEvent`. Enums `OrderStatus`, `OrderType`, `OutboxStatus` (`PENDING, PROCESSING, PUBLISHED, FAILED`).
- **createOrder:** for each item it fetches the product from product-service and requires status `PUBLISHED`/`ACTIVE`. It forces digital quantity to 1, rejects physical items (policy), and computes the total **on the server** (the client price is never trusted). It generates `ORD-<timestamp>-XXXX` and saves the order as `PENDING`.
- **State machine (`isValidTransition`):** e.g. `PENDING → PAYMENT_PENDING | PAID | CANCELLED | FAILED`, `PAID → PROCESSING | FULFILLED | CANCELLED | REFUNDED`, `FULFILLED → COMPLETED | REFUNDED`. Illegal transitions → 400.
- **`markOrderPaid` (internal, called by payment-service) — the core of reliability:**
  1. **Idempotent:** if already `PAID`, it returns success without doing anything again.
  2. It rejects `CANCELLED`/`REFUNDED` orders.
  3. **Amount check:** the paid amount must equal the order total exactly (`BigDecimal.compareTo`).
  4. It sets `PAID` **and inserts an `order.paid` outbox row in the same `@Transactional`**, so both commit or neither does. It reuses an existing row if one already exists.
  5. It tries **immediate synchronous fulfillment** via Feign. On success the outbox row → `PUBLISHED`. On failure the row stays `PENDING` with `lastError` set; payment is **not** rolled back.
  6. It sends the confirmation email defensively (try/catch; failure is only logged).
- **`OutboxPublisherService`** (`@Scheduled` every 2s, batch of 20):
  - **Claims** each event with an atomic `UPDATE … SET status=PROCESSING WHERE status=PENDING` in a `REQUIRES_NEW` transaction. Only one worker can win, so there is no double processing even with several instances.
  - It calls fulfillment. Success → `PUBLISHED`. Failure → `retryCount++`, `nextRetryAt = now + min(300, 2^n × 2)` seconds (exponential backoff capped at 5 min). After **20 attempts** → `FAILED` (logged CRITICAL for manual handling).
  - A **stale recovery** job (every 60s) resets events stuck in `PROCESSING` for over 2 min (crash mid-processing) back to `PENDING`.
- **`OrderExpiryService`** (every 60s): `PENDING` orders older than **30 minutes** → `CANCELLED`.
- Other endpoints: my orders, `/vendor/my-sales`, `/admin`, cancel, `/internal/{id}/vendor-breakdown` (used by the ledger), `/internal/{id}/refund-cancel`.

### 4.7 Payment Service — :8091, `payment_db`
- **Entities:** `PaymentTransaction`, `VendorLedger`, `Refund`.
- **Flow:**
  1. `POST /api/v1/payments/create-order` creates a Razorpay order (or a simulated one) and **records the amount**.
  2. `POST /api/v1/payments/verify`:
     - Ownership check: the caller's `X-User-Id` must match the transaction's owner (IDOR protection; admins exempt).
     - **Idempotency:** if the transaction is already `SUCCESS`, it returns the cached success. If `REFUNDED`, it rejects.
     - **Signature check:** `HMAC-SHA256(razorpay_order_id + "|" + razorpay_payment_id, key_secret)` compared in constant time.
     - The **amount recorded at create-order time is authoritative**. A different client-supplied amount is ignored, which stops "pay ₹1, claim ₹999".
     - Marks the transaction `SUCCESS`, then `PaymentOrderSyncService.syncPaymentToOrder` → Feign `mark-paid` on order-service. Then it records ledger entries.
  3. `POST /webhook` verifies the `X-Razorpay-Signature` HMAC when a webhook secret is configured.
- **90/10 ledger (`VendorLedgerService`):** for each vendor in the order (from order-service's vendor-breakdown): `platformFee = gross × 0.10` (rounded HALF_UP to 2 dp), `net = gross − fee`. **Idempotent per (orderId, vendorId)**: the existing row is returned, and a unique-constraint race is caught as `DataIntegrityViolation`.
- **Refunds (`RefundService`):** a full refund marks ledger rows `REFUNDED`. A partial refund is spread **proportionally** to each vendor's share of the gross → `PARTIALLY_REFUNDED`. Order-service `refund-cancel` revokes entitlements in fulfillment.
- **Background jobs:**
  - `PaymentOrderReconciler` (every 5s): retries payments whose order sync failed, using a DB **lease** (`tryAcquireLease`, `REQUIRES_NEW`) so only one worker handles each. Max 20 attempts.
  - `reconcileLedgerEntries` (every 60s): backfills any successful payment missing ledger rows.
  - `reconcilePendingRefundCancellations` (every 60s).
- **Simulator:** `PaymentSimulator` is active only if `app.payment.simulator.enabled=true` **and** no real Razorpay keys are set. With real keys it switches off automatically.
- Vendor endpoints: `/vendor/earnings`, `/vendor/ledger` (own data only → 403 for other vendors). Admin: `/admin/all`.

### 4.8 Fulfillment Service — :8088, `fulfillment_db`
- **Entities:** `Fulfillment`, `Entitlement` (user, product, order, status `ACTIVE`/`REVOKED`, optional expiry), `DownloadRecord` (audit log of every download attempt with IP and user agent).
- `POST /internal/fulfill`: creates one entitlement per product. **Idempotent:** `existsByOrderIdAndProductId` skips duplicates, so outbox retries are safe.
- `GET /api/v1/downloads/{productId}`: finds the newest **ACTIVE, non-expired** entitlement for this user. Revoked or expired → denied and logged. Otherwise it asks product-service (internal) for a signed URL and returns it.
- `GET /entitlements`: "My Library", enriched with product details and a display license key (`BV-xxxx…`).
- `POST /internal/revoke-by-order`: on refund, all entitlements for that order → `REVOKED`, so downloads stop immediately.

### 4.9 Notification Service — :8090 (stateless)
- `POST /api/v1/notifications/email/verification|order-confirmation|entitlement-ready|password-reset`.
- `EmailService` + `EmailTemplateBuilder` (HTML emails), `AsyncConfig` (sending runs on a thread pool).
- Callers use it **defensively**: short timeouts, wrapped in try/catch. A mail failure never breaks a purchase.

---

## 5. End-to-end purchase flow (explain with this)

1. **Login:** `POST /auth/login` → identity checks the BCrypt hash → returns access JWT (15 min) + refresh token (7 days).
2. **Browse:** `GET /products` (public) → gateway → `lb://product-service` (round-robin across 8084/8085).
3. **Cart:** `POST /cart/items` → cart-service validates the product via Feign and saves it to `cart_db`.
4. **Order:** `POST /orders` → order-service re-fetches prices from product-service, computes the total on the server, saves `PENDING`.
5. **Create payment:** `POST /payments/create-order` → Razorpay order id, with the amount recorded.
6. The customer pays (Razorpay checkout, or the simulator).
7. **Verify:** `POST /payments/verify` → HMAC check → tx `SUCCESS` → Feign `POST /orders/internal/{id}/mark-paid`.
8. **mark-paid:** in one DB transaction, the order becomes `PAID` and an outbox row is inserted → immediate Feign call to fulfillment → entitlement created → outbox `PUBLISHED`. *(If fulfillment is down, the outbox publisher retries until it is back.)*
9. **Ledger:** payment-service gets the vendor breakdown and writes the 90/10 rows.
10. **Email:** order confirmation (defensive).
11. **Download:** `GET /downloads/{productId}` → entitlement check → signed URL → `GET /products/assets/download?key&expires&signature` → HMAC + expiry check → file streamed.

**Refund:** admin `POST /payments/refund` → `Refund` row → ledger reversal (full or proportional) → order `refund-cancel` → fulfillment revokes entitlements → download attempts now fail.

---

## 6. Security — layer by layer

| Threat | Defence | Where |
|---|---|---|
| Stolen or forged identity | HS256-signed JWT, 15-min expiry | `JwtService`, `JwtGatewayFilter` |
| Client spoofs `X-User-Id` | Gateway strips it and re-injects it from verified JWT claims | `JwtGatewayFilter` |
| Bypassing the gateway (calling :8087 directly) | `X-Gateway-Secret` required, compared in constant time | `DownstreamSecurityFilter` |
| Calling internal endpoints from outside | `/internal/` and `/download-url` blocked at the gateway | `JwtGatewayFilter` |
| IDOR (reading someone else's data) | Owner check against `X-User-Id` in services (orders, payments, ledger, cart) | controllers/services |
| Privilege escalation | Role checks (`ROLE_ADMIN`, `ROLE_VENDOR`), vendor must be `APPROVED` | `SecurityConfig`, `VendorAuthorizationService` |
| Password leak | BCrypt cost 12 | identity `SecurityConfig` |
| Refresh-token theft | Rotation + family revocation on reuse | `RefreshTokenService` |
| Payment tampering | Razorpay HMAC verification; server-side amount; webhook HMAC | `RazorpayPaymentService`, `PaymentController` |
| Download-link sharing or tampering | HMAC-signed link with expiry + entitlement check before issuing | `MinioStorageService`, `FulfillmentService` |
| Timing attacks on secret comparison | `MessageDigest.isEqual` | gateway secret, signatures |
| XSS / injection | `HtmlSanitizer`, JPA parameter binding, Bean Validation (`@Valid`) | common-library, DTOs |
| Error-message leakage | Generic 500 + correlation ID | `GlobalExceptionHandler` |
| Brute force / abuse | Rate limiting → 429 | gateway |
| CORS abuse | Allow-list of local origins only | gateway |
| Sensitive data at rest | AES-GCM attribute converter | common-library |

Recent hardening (in the working tree): removed a **Referer/Origin-based bypass** of the gateway secret (a client could send `Referer: swagger` to skip the check); blocked `/download-url` at the edge (any logged-in user could mint links for unpurchased products); made `ApiResponseAdvice` report real status codes; added specific exception handlers.

---

## 7. Reliability and consistency patterns

- **Transactional Outbox:** solves the **dual-write problem** (updating the DB *and* calling another service can't be atomic). We write the "intent" (outbox row) in the same local transaction as the state change, then deliver it asynchronously with retries. This gives **at-least-once** delivery, so the receiver must be **idempotent** (fulfillment checks `existsByOrderIdAndProductId`).
- **Idempotency everywhere:** mark-paid (already PAID → no-op), payment verify (already SUCCESS → cached), ledger (unique per order+vendor), fulfillment (unique per order+product).
- **Saga-like compensation:** a refund flows through payment → ledger reversal → order cancel → entitlement revoke. This is a *choreographed compensation* without a saga framework.
- **Reconciliation jobs:** payment-to-order sync (5s), ledger backfill (60s), refund-cancel (60s), order expiry (60s), stale outbox recovery (60s).
- **Concurrency control:** atomic conditional UPDATE to claim outbox events; DB leases for payment sync; unique constraints as a final guard.
- **Graceful degradation:** notifications are best-effort; a Feign failure maps to 502/503 with a friendly message.
- **Process supervision:** `start-active-stack.js` restarts any crashed JVM after 4s.

---

## 8. Data design (per database)

| DB | Main tables |
|---|---|
| identity_db | auth_credentials, user_profiles, user_addresses, vendor_profiles, refresh_tokens, password_reset_tokens, verification_tokens |
| product_db | products, categories |
| cart_db | carts, cart_items |
| order_db | orders, order_items, outbox_events |
| payment_db | payment_transactions, vendor_ledger, refunds |
| fulfillment_db | fulfillments, entitlements, download_records |

- Primary keys are **UUIDs**, safe to generate in any service without coordination.
- Money uses **`BigDecimal`** with explicit rounding, never `double`.
- Schema is managed by **Hibernate `ddl-auto=update`**, plus a `schema.sql` in product-service.
- References across services (e.g. `order.userId`, `ledger.vendorId`) are **plain UUID columns, not foreign keys**, because they live in different databases.

---

## 9. Configuration and running

- Each service has `src/main/resources/application.properties` (migrated from YAML in the working tree). Secrets come from the root **`.env`** via `spring.config.import=optional:file:../../.env[.properties]`. Real environment variables override them (**12-factor config**).
- Key secrets: `JWT_SECRET` (must match in identity and gateway), `GATEWAY_SECRET` (shared by gateway and services), `DB_PASSWORD`, `RAZORPAY_KEY_ID/SECRET`.
- Start: `mvn clean package -DskipTests` in `backend/`, then `node start-active-stack.js` (Eureka first, then services, gateway last). Frontend: `npm run dev` in `frontend/customer-portal`.
- JVMs run with small heaps (`-Xmx320m`, C1-only JIT) so 10 JVMs fit on a laptop (about 2.3 GB total).
- URLs: Eureka `http://localhost:8761`, Swagger `http://localhost:8080/swagger-ui.html`, app `http://localhost:5173`.
- Windows-specific fix: each `main()` sets `jdk.net.unixdomain.tmpdir` because JDK 21 NIO needs a writable dir for its internal AF_UNIX socket.

---

## 10. Frontend

- React 19 SPA with Vite. The dev server **proxies `/api` → `http://localhost:8080`**, so the browser sees same-origin requests (no CORS issues in dev).
- `services/apiClient.js` is a central fetch wrapper. It adds `Authorization` and `X-Correlation-ID`, has a 10s timeout via `AbortController`, and a typed error hierarchy (`UnauthorizedError`, `ForbiddenError`, `RateLimitError`…). **On a 401 it calls `/auth/refresh` and retries once.** An optional mock mode (`VITE_USE_MOCK_API=true`) is **off by default**.
- `AuthContext` holds the logged-in user and role. `RouteGuard` restricts pages by role.
- Pages: Home, Catalog, ProductDetail, Cart, Checkout, OrderConfirmation, OrderDetails, Account/Library, VendorDashboard, AdminDashboard, Login/Register/Forgot/Reset password, Wishlist.
- Tokens are stored in `localStorage` (`bytevault_auth_token`, `bytevault_refresh_token`). See the Q&A for the trade-off.

---

## 11. Testing

- About 52 test classes across modules (unit tests with Mockito, Spring slice tests, security tests, H2 in-memory DB for identity tests).
- **Contract tests** (`CartProductContractTest`, `OrderFulfillmentContractTest`, `PaymentOrderContractTest`) check that the Feign client and the provider controller agree on paths, payloads and headers.
- `GatewayEdgeHardeningTest` (new) covers CORS origin rules and internal-path blocking.
- Docs report **295 tests, 0 failures** from `mvn clean test`. Re-run before the review to confirm with the current uncommitted changes.
- Live scripts: `verify_7b_outbox_retry.ps1` (kill fulfillment → pay → restart → entitlement appears), `verify_priority11_live.ps1` (multi-vendor ledger, refunds, IDOR), `tools/verify-suite2-matrix.ps1` (100-request load-balancing latency).

---

## 12. ⚠️ Docs vs code — know these before the reviewer finds them

| Topic | Older docs say | Code actually does | What to say |
|---|---|---|---|
| Outbox backoff | "2s→30s cap, ~8.5 min window" | `min(300, 2^n×2)` s → 4, 8, 16, 32, 64, 128, 256, then 300s cap; 20 attempts ≈ **68 minutes** total | Quote the code. Or change the cap to 30 in `OutboxPublisherService.recordPublishFailure` if you want the docs to be right |
| Download link TTL | 5 min (`signed-url-ttl-ms=300000`) | **15 min** hard-coded in `ProductService` (`generatePresignedUrl(key, 15)`); no such property exists | Say 15 minutes, or change the code to 5 |
| Frontend 401 refresh | README: "not implemented" | `apiClient.js` **does** refresh on 401 and retries | Say it's implemented |
| React version | React 18 | **React 19.2** | React 19 |
| Who calls fulfillment | Outbox publisher | `markOrderPaid` calls fulfillment **synchronously first**; the outbox is the retry fallback | "Fast path is sync; the outbox guarantees delivery if it fails" |
| Migrations | "Liquibase" | **Hibernate `ddl-auto=update`** (no Liquibase dependency) | Say Hibernate auto-DDL; Flyway/Liquibase is future scope |
| docker-compose | (implied deployment) | `backend/docker/docker-compose.yml` is **legacy**: Redis, RabbitMQ, 10 Postgres containers | Say the active stack runs natively; compose is outdated |
| Config | YAML / config-server | Now `.properties` + `.env`; config-server dormant | 12-factor `.env` config |
| Uncommitted work | — | 58 files changed (yml→properties, security fixes) are **not committed** | **Commit before the review** so the branch matches the demo |

---

## 13. Viva questions and answers

### Architecture
**Q: Why microservices and not a monolith?**
Independent deployment and scaling (we scale product-service to 2 instances because catalog reads are the hottest path), fault isolation (notification down ≠ checkout down), clear domain ownership, and a separate DB per service. Trade-off: network latency, distributed consistency and operational complexity. We handle those with the outbox, idempotency and reconcilers.

**Q: What is a bounded context? Give examples.**
A boundary within which a domain model is consistent. "Product" in the catalog has description and images. In an order it's a snapshot (name, price, vendorId at purchase time). In fulfillment it's just a productId plus an entitlement.

**Q: Why database-per-service?**
Loose coupling: a schema change in one service can't break another, each can scale independently, and there is no shared-DB bottleneck. Cost: no cross-DB joins or transactions. We use API calls, data snapshots and eventual consistency instead.

**Q: What does the API Gateway do? Why not call services directly?**
Single entry point: routing, JWT authentication, CORS, rate limiting, correlation IDs, Swagger aggregation, hiding internal endpoints. Clients need only one URL, and services are not exposed directly (the gateway secret enforces it).

**Q: How does service discovery work?**
Each service registers with Eureka by `spring.application.name`. The gateway and Feign clients resolve `lb://order-service` through the registry and pick an instance with Spring Cloud LoadBalancer (round-robin). Heartbeats keep the registry current. Dead instances are evicted.

**Q: Client-side vs server-side load balancing?**
Ours is **client-side**: the gateway or Feign caller picks the instance itself from the Eureka list. Server-side would be a separate LB (Nginx/ELB) in front.

**Q: Why did you remove RabbitMQ and Redis?**
At our scale they added operational fragility (extra daemons, connection failures, message loss on ungraceful exits) and the classic dual-write bug (DB commit succeeds, publish fails). The outbox in PostgreSQL gives atomicity with the state change and retries, with no broker. Trade-off: polling latency (about 2s) and less fan-out flexibility. At higher scale we'd use the outbox plus CDC (Debezium) into Kafka.

**Q: Synchronous vs asynchronous communication — what do you use?**
Synchronous REST over Feign for request/response (validate product, mark paid). Asynchronous behaviour comes from scheduled background jobs (outbox publisher, reconcilers). That gives eventual consistency without a broker.

**Q: Why is config-server dormant?**
For a single-machine deployment, `.env` plus per-service properties (12-factor) is simpler and removes a startup dependency. Config Server would be useful with many environments or runtime refresh.

### Reliability
**Q: Explain the Transactional Outbox pattern.**
Problem: "update order to PAID" and "tell fulfillment" can't be atomic across two systems. Solution: in the same local DB transaction, update the order **and** insert an `outbox_events` row. A background publisher reads pending rows and delivers them, retrying until success. If the transaction rolls back, neither happens. If it commits, delivery is guaranteed eventually (at-least-once).

**Q: At-least-once means duplicates. How do you handle them?**
Every consumer is idempotent. Fulfillment skips an existing (orderId, productId). mark-paid is a no-op if already PAID. The ledger is unique per (orderId, vendorId) and catches the constraint race.

**Q: Fulfillment-service is down when a customer pays. What happens?**
Payment succeeds and the order becomes PAID with an outbox row. The immediate call fails, so the row stays PENDING. The publisher retries with exponential backoff (4s, 8s, 16s… capped at 5 min, up to 20 attempts). When fulfillment comes back, the next attempt creates the entitlement and marks the row PUBLISHED. Demonstrated by `verify_7b_outbox_retry.ps1`.

**Q: What if two order-service instances run the publisher?**
Each event is claimed with an atomic `UPDATE … WHERE status='PENDING'`. Only one instance gets an updated row count of 1, so there is no double processing. Events stuck in PROCESSING (crash) are reset after 2 min.

**Q: What happens after 20 failed attempts?**
The event is marked `FAILED` and logged CRITICAL for manual or admin reconciliation. That's the dead-letter equivalent.

**Q: Is this a Saga?**
The refund path is a choreographed compensation (ledger reversal → order cancel → entitlement revoke). The purchase path is the outbox plus idempotent steps. We don't use a saga orchestrator; Axon or Temporal would be the next step.

**Q: What if payment succeeds but the order sync fails?**
The tx is saved as SUCCESS with a pending sync status. `PaymentOrderReconciler` retries every 5s under a DB lease (max 20 attempts). mark-paid is idempotent, so retries are safe.

**Q: What about orders that are never paid?**
`OrderExpiryService` cancels PENDING orders older than 30 minutes, every 60 seconds.

### Security
**Q: How does authentication flow through the system?**
Identity issues an HS256 JWT. The gateway validates the signature and expiry, strips client-supplied identity headers, and injects `X-User-Id/Roles/Email` plus `X-Gateway-Secret`. Downstream services trust those headers only when the secret matches.

**Q: Why HS256 rather than RS256?**
HS256 uses one shared secret. That is simple, and only identity and the gateway need it. RS256 (private key signs, public key verifies) is better when many parties verify tokens, because the verifiers can't forge them. That's an upgrade path.

**Q: JWT is stateless — how do you log out?**
Logout revokes the refresh token in the DB, so no new access tokens can be minted. The current access token lives at most 15 minutes. A deny-list (e.g. Redis) would make logout immediate, but it reintroduces state.

**Q: What is refresh-token rotation and reuse detection?**
Each refresh returns a new refresh token and revokes the old one, all in one "family". If a revoked token is presented again, someone has a copy, so the whole family is revoked and both attacker and user must log in again.

**Q: Why store passwords with BCrypt?**
Slow, salted, adaptive hash (cost 12 ≈ 2^12 rounds), which resists brute force and rainbow tables. Never reversible.

**Q: What stops someone calling order-service on port 8087 directly?**
`DownstreamSecurityFilter` requires `X-Gateway-Secret` (constant-time compare). In production we'd add network isolation (private subnet) and mTLS.

**Q: What is IDOR and how do you prevent it?**
Insecure Direct Object Reference: changing an ID in the URL to see someone else's data. Identity always comes from the gateway-verified `X-User-Id`, never the request body, and services compare it to the resource owner (403 otherwise).

**Q: How do signed download links work?**
`signature = HMAC-SHA256(key:expires, secret)`. The server recomputes and compares in constant time, and rejects if expired. Changing the key or expiry breaks the signature. A link is only issued after an ACTIVE entitlement check, and a refund revokes the entitlement.

**Q: How is Razorpay payment verified?**
Razorpay returns `order_id`, `payment_id` and `signature`. We compute `HMAC-SHA256(order_id|payment_id, key_secret)` and compare. The amount comes from our create-order record, not the client.

**Q: Why constant-time comparison?**
`String.equals` returns early at the first mismatched character, so response time leaks how many characters matched (a timing attack). `MessageDigest.isEqual` takes the same time regardless.

**Q: Storing tokens in localStorage — is that safe?**
It's vulnerable to XSS (any injected script can read it). Mitigations: input sanitisation, React's auto-escaping, short 15-min tokens. The stronger option is HttpOnly + Secure + SameSite cookies for the refresh token. That's listed as future work.

**Q: Rate limiting — limitations?**
In-memory per gateway instance with a fixed 60s window. With several gateways the limit multiplies. A distributed limiter (Redis token bucket via `RequestRateLimiter`) fixes that.

### Data and business logic
**Q: How is the 90/10 split computed?**
For each vendor in an order: `fee = gross × 0.10` (HALF_UP, 2 dp), `net = gross − fee`. Computing net by subtraction guarantees `fee + net = gross` exactly, with no rounding drift.

**Q: Why BigDecimal for money?**
`double` is binary floating point (0.1 + 0.2 ≠ 0.3). BigDecimal is exact decimal with controlled rounding.

**Q: How are partial refunds split across vendors?**
Proportionally: vendor share = vendorGross / totalGross × refundAmount. `refundedAmount` is capped at gross. Status becomes `PARTIALLY_REFUNDED` or `REFUNDED`.

**Q: Why snapshot price/vendor in order_items?**
Prices change and products get deleted. An order must keep what was actually sold, and it avoids cross-service calls when showing history.

**Q: Why UUID primary keys?**
Generated anywhere without a central sequence, they don't reveal record counts (unlike 1, 2, 3), and they are safe to merge across services.

**Q: How do you avoid N+1 Feign calls when checking vendor approval?**
`VendorAuthorizationService` caches results: 60s TTL when approved, 2s when not, so a newly approved vendor isn't blocked for a minute.

### Spring specifics
**Q: What does `@Transactional(propagation = REQUIRES_NEW)` do and why use it in the outbox?**
It suspends the outer transaction and starts a new one that commits on its own. Claiming an event and recording success or failure must commit even if other work fails, and they must be visible to other instances immediately.

**Q: What is `@Scheduled(fixedDelay)` vs `fixedRate`?**
`fixedDelay` waits N ms after the previous run *finishes* (no overlap). `fixedRate` starts every N ms regardless. We use fixedDelay for all jobs.

**Q: What is OpenFeign?**
A declarative HTTP client: you write an interface with `@FeignClient(name="order-service")` and Spring generates the implementation, using Eureka and the LoadBalancer. Interceptors add the correlation ID and gateway secret.

**Q: What's `@RestControllerAdvice` / `ResponseBodyAdvice`?**
Global hooks across all controllers. `GlobalExceptionHandler` turns exceptions into consistent error JSON. `ApiResponseAdvice` wraps successful bodies in the standard envelope.

**Q: Why is the gateway reactive (WebFlux) but the services are servlet (MVC)?**
The gateway mostly does I/O proxying, so a non-blocking event loop (Netty) handles many concurrent connections with few threads. Services do blocking JPA/JDBC work, which suits the thread-per-request MVC model.

**Q: What is MDC / correlation ID?**
Mapped Diagnostic Context is a per-thread map that SLF4J includes in log lines. The gateway creates `X-Correlation-ID`, every service puts it in MDC and Feign forwards it, so you can grep one ID across all logs to trace a request.

### Testing and ops
**Q: How did you test inter-service integration?**
Contract tests on Feign clients vs controllers, Mockito unit tests, live PowerShell/Node scripts through the gateway (purchase, refund, IDOR, LB distribution), and a forced-failure outbox test.

**Q: How would you deploy this to production?**
Dockerise each service, use Kubernetes (Deployments + Services, so K8s DNS could replace Eureka), managed PostgreSQL per service, secrets in Vault or K8s Secrets, TLS at the ingress, CI/CD pipeline, centralised logs (ELK), metrics (Prometheus/Grafana), tracing (Zipkin/OpenTelemetry).

**Q: What would you improve next?**
Circuit breakers (Resilience4j) on Feign calls; Flyway migrations instead of `ddl-auto=update`; RS256 JWT; HttpOnly cookie for the refresh token; distributed rate limiter; distributed tracing; outbox + CDC/Kafka at scale; re-enabling physical goods (inventory/shipping modules exist).

**Q: Weaknesses you know of?**
Be honest: `markOrderPaid` makes a synchronous Feign call *inside* the DB transaction (a slow fulfillment holds the transaction open; moving the call after commit would be cleaner); no circuit breaker; per-instance rate limiting; Hibernate auto-DDL; the single shared gateway secret is a static credential.

### CO-1: SOAP vs REST (course outcome)
**Q: Why REST over SOAP?**
REST: resource URIs + HTTP verbs, lightweight JSON, stateless, cacheable, documented with OpenAPI, easy for browsers. SOAP: XML envelope, WSDL contract, WS-Security/WS-ReliableMessaging, heavier but strongly typed, still used in banking and legacy integrations. A browser SPA plus microservices fits REST. See `BYTEVAULT_SOAP_VS_REST_ARCHITECTURE.md`.

---

## 14. 2-minute demo script

1. Eureka dashboard → show all services UP, with product-service ×2.
2. Swagger at the gateway → pick a service from the dropdown (aggregation).
3. Log in as customer → JWT in the response (decode it on jwt.io to show the `id`/`role` claims).
4. Call `/api/v1/orders/internal/...` through the gateway → **403** (internal blocked).
5. Call order-service directly on :8087 without the secret → **403** (zero trust).
6. Buy a product end to end in the UI → entitlement in Library → download works.
7. Tamper with the `signature` in the download URL → **403**.
8. Vendor login → earnings show 90% of the price. Admin → refund → download now denied.
9. (If time) kill fulfillment, pay, restart it → the entitlement appears automatically (outbox).
