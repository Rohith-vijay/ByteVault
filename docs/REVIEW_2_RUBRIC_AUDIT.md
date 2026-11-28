# ByteVault Media — Review 2 Readiness Audit (final, verified live)

_Final verification: 2026-11-28 · Branch `review2-final` · Everything below was measured on a clean Maven build and a live stack started with `mvn spring-boot:run`._

## Verification results

| Check | Command | Result |
|---|---|---|
| Clean build + all unit/integration/contract tests | `mvn -f backend\pom.xml clean install` | **BUILD SUCCESS: 337 tests, 0 failures, 0 errors, 0 skipped** (15 modules) |
| Full business workflow through the gateway | `node tools\e2e-swagger-workflow.js` | **76/76** (incl. load balancing 5/5 across 2 product instances) |
| Edge cases / abuse / state machine | `node tools\edge-case-tests.js` | **65/65** ([evidence](evidence/EDGE_CASE_RESULTS.md)) |
| 42-step reviewer demo | `powershell -File tools\demo-requests.ps1` | all 42 steps return the expected status |
| **New feature: refunds** (partial + full, idempotency, ledger reversal, cancel + revoke, 401/403/400/404 rules) | `node tools\refund-feature-tests.js` | **43/43** ([evidence](evidence/REFUND_FEATURE_RESULTS.md)); also verified click-by-click in the admin frontend |
| Failover: kill 1 of 2 product instances under traffic | live | **40/40 requests succeeded**; the dead instance was evicted from Eureka in ~48 s |
| Circuit breaker health | `http://localhost:8087/actuator/health` | `circuitBreakers: UP` |
| Swagger UI and React portal | browser | login → Authorize → protected calls verified |

## Scorecard (estimate)

| # | Rubric | Estimate | Evidence |
|---|---|---|---|
| 1 | Microservice Implementation, Discovery & Configuration | **9–10** | Eureka with fast eviction; env-driven `.properties`; Resilience4j circuit breaker; outbox; global error contract |
| 2 | JWT Authentication & Security | **10** | Generation, validation, expiry and refresh rotation, RBAC + ownership, protected endpoints, consistent 401/403 errors; all exercised live |
| 3 | API Gateway & Service Integration | **10** | `lb://` routing, live load balancing and failover, retry on refused connections, Feign with correlation IDs, outbox |
| 4 | Testing, Validation & Demonstration | **9–10** | JUnit 5 + **AssertJ** + Mockito + **Spring Boot Test** (`@SpringBootTest`, `@DataJpaTest`, MockMvc) + WireMock contract tests + parameterized tests + 3 live suites |
| 5 | Implementation of Review 1 tasks | **9–10** | All Review 1 features implemented and demonstrated. **Commit and push** so GitHub reflects the work (the rubric asks for GitHub code updates). |

**Remaining honest caveats:**
- `config-server` runs but services don't import from it; config is environment-driven.
- Git history is dominated by one author.
- Nothing from this preparation is committed yet.

---

## Bugs found and fixed in this pass (all covered by tests)

| # | Bug | How it was found | Fix | Test |
|---|---|---|---|---|
| 1 | **Refund crashed with 500** for any order whose payment had been retried (`findByOrderId` expected exactly one transaction) | edge-case suite | Look up the latest **captured** payment | `PaymentTransactionRepositoryJpaTest`, `RefundEdgeCaseTest` |
| 2 | Refund of an order with **no payment** returned 200 | edge-case suite | 404 "No captured payment" | `RefundEdgeCaseTest` |
| 3 | Customer could **cancel a PAID order** and keep the product with no refund | edge-case suite | Only PENDING / PAYMENT_PENDING can be cancelled; paid orders go through the refund flow | `OrderCancellationRulesTest` (parameterized) |
| 4 | product-service down → order returned **400** "Failed to validate product" | code review | **503** + Resilience4j **circuit breaker** (fail fast, auto-recovery) | `ProductCatalogClientCircuitBreakerTest` |
| 5 | Unknown product in an order → 400 | code review | 404 | edge-case suite |
| 6 | Download without purchase / expired / revoked → 400 | edge-case suite | 403 | `FulfillmentSecurityTest` |
| 7 | Vendor editing another vendor's product → 400 | edge-case suite | 403 | `ProductLifecycleAndOwnershipTest` |
| 8 | Force-stopped instance **never left Eureka** (self-preservation) → gateway routed to a dead port → 500 | live testing | Self-preservation off, 5 s eviction, 10 s heartbeat / 30 s lease, 10 s registry and load-balancer cache | live failover test |
| 9 | No retry when the chosen instance was dead | live testing | Gateway `Retry` filter on `ConnectException` only (never re-processes a request) | live failover: 40/40 OK |
| 10 | Services registered with the **Wi-Fi IP**; changing network broke all routing | live testing | Register as `localhost` (configurable) | E2E |
| 11 | STS / IDE launch failed: no DB password (`.env` not loaded), loopback-socket error | STS run | `spring.config.import` of `.env`; socket-dir guard in every `main()` | STS-style launch of all 9 services |

_Fixed earlier (Review 1 preparation), all with tests:_ CORS origin reflection, the `Referer: swagger` gateway-secret bypass, any user minting download links, the underpayment attack, error-handler status codes, response-envelope status, the tampered-download 500, and the hardcoded DB password.

---

## Testing inventory (criterion 4)

| Kind | Where | What it proves |
|---|---|---|
| Unit (JUnit 5 + Mockito) | every service | business rules, state machines, signatures, ledger maths, refund maths |
| **AssertJ** | `ErrorHandlingAndEnvelopeWebTest`, `OrderRepositoryJpaTest`, `OrderCancellationRulesTest`, `ProductCatalogClientCircuitBreakerTest`, `PaymentTransactionRepositoryJpaTest`, `RefundEdgeCaseTest`, `GatewayEdgeHardeningTest` | fluent, readable assertions across 5 modules |
| **Repository (`@DataJpaTest`, H2)** | order-service, payment-service | cascade / orphan removal, unique constraint → 409, derived queries, expiry query, outbox ready-query + atomic claim, captured-payment lookup |
| **Web layer (MockMvc)** | common-library | the full HTTP error contract (400/403/404/405/409/415/502-503/500, no leaks) and the envelope |
| **Spring Boot Test** (`@SpringBootTest`) | 8 classes | security filters, contexts, end-to-end flows |
| **Contract (WireMock)** | cart→product, order→fulfillment, payment→order | consumer expectations of provider APIs |
| **Parameterized** | `OrderCancellationRulesTest` | every order status vs the cancellation rule |
| **Resilience** | `ProductCatalogClientCircuitBreakerTest` | CLOSED → OPEN → fail fast (no network call) → HALF_OPEN → CLOSED |
| **Live E2E / edge / demo** | `tools/*.js`, `tools/demo-requests.ps1` | 76 + 65 + 42 checks through the real gateway |

Per-module test counts (final run): api-gateway 15 · cart 19 · common-library 24 · config 1 · discovery 1 · fulfillment 14 · identity 17 · inventory 26 · notification 6 · **order 71** · **payment 60** · product 57 · shipping 17 · support 6 · warehouse 3 = **337**.

---

## Run & demo documents
- **New feature demo (refunds), frontend + Swagger:** [REFUND_FEATURE_DEMO.md](REFUND_FEATURE_DEMO.md)
- **Click-by-click Swagger demo:** [SWAGGER_DEMO_SIMPLE.md](SWAGGER_DEMO_SIMPLE.md)
- **Every request with JSON + actual response:** [DEMO_API_REQUESTS.md](DEMO_API_REQUESTS.md)
- **Viva Q&A:** [REVIEW_2_VIVA_QA.md](REVIEW_2_VIVA_QA.md)
- **Run guide (Maven / cmd / STS):** [REVIEW_1_DEMO_WORKFLOW.md](REVIEW_1_DEMO_WORKFLOW.md)
