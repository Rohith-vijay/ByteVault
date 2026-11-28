# ByteVault — Review 2 Viva: Likely Questions & Answers

Short, accurate answers with the file to open if the reviewer asks "show me".

---

## 1. Microservices, Service Discovery & Configuration

**Q: Why microservices? How did you split the system?**
By business capability (bounded contexts): identity, product, cart, order, payment, fulfillment, notification. Each service owns its own PostgreSQL database (database-per-service), so it can be deployed, scaled and fail independently. Shared cross-cutting code lives in `common-library`: security filter, error handling, response envelope, correlation IDs.

**Q: How does service discovery work?**
`discovery-server` is a Eureka server (`@EnableEurekaServer`, :8761). Every service is a Eureka client that registers under its `spring.application.name`. The gateway routes to `lb://<service-name>`, and Feign clients use `@FeignClient(name = "product-service")`. Neither uses hardcoded hosts or ports.
→ `backend/api-gateway/src/main/resources/application.properties`, `order-service/.../client/ProductClient.java`

**Q: What happens if a service instance dies?**
- **Heartbeats:** instances send one every 10 s. Eureka evicts an instance 30 s after its last heartbeat, and the eviction job runs every 5 s (`eureka.server.*`). Self-preservation is off for this small deployment.
- **Fast cache refresh:** clients and the load balancer refresh their instance list every 10 s.
- **Gateway retry:** if the gateway picks a dead instance and the connection is refused, it retries on another instance. It only retries when the connection itself failed (`java.net.ConnectException`), so the request never reached a server and nothing is processed twice.

**Q: Show load balancing.**
Start a second product instance: `mvn -pl product-service spring-boot:run -Dspring-boot.run.arguments=--server.port=8095`. Eureka shows 2 instances. Calls to `GET /api/v1/products` alternate between them; each logs `handled by instance on port: <port>`. Verified at 5 / 5.

**Q: How is configuration managed?**
- `application.properties` per service, with `${ENV_VAR:default}` placeholders.
- Secrets (DB password, JWT secret, gateway secret) come from the git-ignored `.env`, loaded by `spring.config.import=optional:file:../../.env[.properties]`. Real environment variables override it.
- The Eureka URL and registration hostname can also be overridden (`EUREKA_SERVER_URL`, `EUREKA_INSTANCE_HOSTNAME`).
- There's a `config-server`, but the services currently use local properties. Be honest about this if asked.

**Q: How do you handle errors robustly?**
1. **One `GlobalExceptionHandler`** (common-library) maps errors to 400, 401, 403, 404, 405, 409, 415, 502/503 and 500. The 500 response never leaks internals and carries the correlation ID.
2. **One response envelope** (`ApiResponseAdvice`): `{success, message, data, status, timestamp}` with the real HTTP status.
3. **Resilience4j circuit breaker** on order-service → product-service (`ProductCatalogClient`). When product-service fails repeatedly, the circuit opens and orders fail fast with **503** instead of hanging. After 15 s it half-opens and recovers automatically.
4. **Transactional outbox:** the order's PAID status and an `order.paid` event are written in **one DB transaction**. A scheduler publishes the event to fulfillment with retries and backoff, so the event can't be lost even if fulfillment is down.
5. **Payment→order sync reconciler:** a background job retries any payment that couldn't be synced to the order.

**Q: Show the circuit breaker.** Open `order-service/.../client/ProductCatalogClient.java` and its test `ProductCatalogClientCircuitBreakerTest`, which proves CLOSED → OPEN → fail-fast (no network call) → HALF_OPEN → CLOSED. Live: `http://localhost:8087/actuator/health` shows the `circuitBreakers` component.

---

## 2. JWT Authentication & Security

**Q: Walk me through login.**
1. `POST /api/v1/auth/login` → identity-service checks the BCrypt (cost 12) password hash.
2. It issues an **HS256 JWT** with claims `sub` (email), `id` and `role`, valid for **15 minutes**, plus a **refresh token** (7 days, stored in the DB).

**Q: Where is the token validated?**
At the **API Gateway** (`JwtGatewayFilter`):
1. Verify the signature and expiry. Anything missing, forged or expired → **401**.
2. **Strip** any `X-User-*` headers the client sent, then inject verified `X-User-Id`, `X-User-Roles` and `X-User-Email`, plus a shared `X-Gateway-Secret`.

**Q: Can someone bypass the gateway and call a service directly?**
No. Each service runs `DownstreamSecurityFilter`, which rejects any request without the correct `X-Gateway-Secret` (constant-time comparison) with **403**. Demo: `curl http://localhost:8087/api/v1/orders/my` → 403.

**Q: How is role-based access implemented?**
- Roles are CUSTOMER, VENDOR and ADMIN.
- Services build a Spring Security context from the gateway headers, then enforce `@PreAuthorize("hasRole('ADMIN')")` and similar (about 50 rules).
- Beyond roles there are **ownership checks**: you can only see or cancel your own orders, and only see your own vendor earnings. Each was tested and returns 403 for other users.
- Vendors need **admin approval** before they can sell.

**Q: Token expiry? Logout?**
- Access tokens expire after 15 minutes → 401, and the client calls `POST /auth/refresh`.
- **Refresh tokens rotate:** each use issues a new one and the old one is rejected (verified).
- Logout revokes the refresh token. The access token is stateless and simply expires, which is the documented trade-off of stateless JWT.

**Q: Can a user make themselves admin?**
No. Registering with `"role":"ADMIN"` → **403**. Spoofing an `X-User-Roles: ROLE_ADMIN` header → still 403, because the gateway strips it.

**Q: What other security measures?**
- CORS allow-list (localhost only; foreign origins get 403).
- Per-IP rate limiting at the gateway.
- `/internal/**` routes blocked at the edge.
- HMAC-SHA256 signed, expiring download URLs (tampering → 403; path traversal rejected).
- Razorpay payment and webhook signature verification.
- Bean Validation on every request DTO.
- Secrets only in `.env`.

---

## 3. API Gateway & Service Integration

**Q: What does the gateway do?**
Single entry point on :8080:
- JWT validation and header hygiene
- CORS and rate limiting
- blocking internal routes
- correlation ID generation
- routing by service name (`lb://`)
- client-side load balancing
- retry on refused connections
- aggregated Swagger UI for all services

**Q: How do services talk to each other?**
Synchronously with **OpenFeign** through Eureka. Every Feign call carries the gateway secret and correlation ID (`CommonFeignConfig`, `FeignCorrelationInterceptor`). For example:
- cart → product: price and availability
- order → product: **server-side pricing**, so the client can't change the price
- payment → order: `mark-paid`, with the amount checked against the order total
- order → fulfillment: through the **outbox**
- fulfillment → product: signed URL
- refund → order → fulfillment: revocation

**Q: Why the outbox pattern instead of calling fulfillment directly?**
A direct call after marking the order PAID can fail, leaving the order paid with no product delivered. The outbox writes the event **in the same transaction** as the status change, and a scheduler delivers it with retries. That gives at-least-once delivery, and the fulfillment side is idempotent. Events are claimed atomically (`claimEventForProcessing`), so two publishers never send the same event; this is tested in `OrderRepositoryJpaTest`.

**Q: How do you trace one request across services?**
The gateway creates an `X-Correlation-ID`. It's propagated through Feign and put in the logging MDC, and every log line shows it in `[…]`. Error responses for 500s include it.

**Q: What happens if product-service is down while ordering?**
503 "Product service is temporarily unavailable". After repeated failures the circuit breaker opens and fails fast. It does **not** return a misleading 400 (that was a bug, fixed).

---

## 4. Testing, Validation & Demonstration

**Q: What testing do you have?**
- **JUnit 5 + AssertJ + Mockito + Spring Boot Test**, across every module:
  - **Unit tests:** services, state machines, signatures, ledger maths.
  - **Repository tests** (`@DataJpaTest`, in-memory H2): orders, the outbox and payments.
  - **Web-layer tests** (MockMvc): the error contract and envelope.
  - **Contract tests** (WireMock): cart→product, order→fulfillment, payment→order.
  - **Integration tests** (`@SpringBootTest`): security and end-to-end order flows.
  - A **circuit-breaker test** using a real Resilience4j breaker.
- **Live suites** through the running gateway:
  - `tools/e2e-swagger-workflow.js`: full business workflow.
  - `tools/edge-case-tests.js`: abuse and boundary cases.
  - `tools/demo-requests.ps1`: the 42-step demo.

**Q: Show negative test cases.**
- Invalid input → 400, wrong password → 401, wrong role → 403, other user's order → 403, duplicate email → 409, unknown product → 404.
- Tampered download signature → 403, underpayment attack → order not marked PAID, refund larger than the payment → 400, double refund → 400.
- Cancelling a PAID order → 400 ("request a refund"), refunding an unpaid order → 404.

See `docs/evidence/EDGE_CASE_RESULTS.md`.

**Q: How is validation done?**
Jakarta Bean Validation (`@NotBlank`, `@Email`, `@Positive`, `@DecimalMin`, `@Size`) on request DTOs with `@Valid`. Failures return 400 with a per-field `errors` map. Business rules are checked in services (digital items limited to quantity 1, product must be published, vendor must be approved, paid orders can't be cancelled).

**Q: How do you run the tests?**
- `mvn -f backend\pom.xml clean install` runs every module's tests.
- With the stack running: `node tools\e2e-swagger-workflow.js` and `node tools\edge-case-tests.js`.

---

## 5. Bugs found & fixed during Review 2 preparation (good to mention)

| Bug | Impact | Fix |
|---|---|---|
| Refund lookup assumed one payment per order | Any order whose payment was retried crashed refunds with **500** | Look up the latest *captured* payment; covered by a regression `@DataJpaTest` |
| Refund of an order with no payment returned 200 | Phantom refunds | 404 "No captured payment" |
| Customer could cancel a **PAID** order | Kept the product without a refund | Only unpaid orders can be cancelled; paid ones go through the refund flow |
| Product-service down → order returned 400 | Misleading error | 503 + circuit breaker |
| Download without purchase / revoked → 400 | Wrong semantics | 403 |
| Stopped instance stayed in Eureka (self-preservation) | Gateway sent traffic to a dead port → 500 | Fast eviction, faster cache refresh, gateway retry on refused connection |
| Services registered with the Wi-Fi IP | Changing network broke all routing | Register as `localhost` (configurable) |
| CORS reflected any origin; `Referer: swagger` bypassed the gateway secret; any user could mint download links; underpayment accepted | Security holes | Fixed in Review 1 preparation; each now has a test |

---

## Quick numbers
- 15 Maven modules; 7 active business services + Eureka + gateway (+ config-server, + 4 optional physical-commerce services)
- 6 PostgreSQL databases (one per service)
- About 80 REST endpoints, all documented in the aggregated Swagger UI
- JWT HS256, 15-minute access token, 7-day rotating refresh token, BCrypt cost 12
- Test counts and results: see `docs/REVIEW_2_RUBRIC_AUDIT.md` (updated after the final run)
