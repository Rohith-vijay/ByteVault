# ByteVault Media — Review 2 Demo-Day Workflow

> Verified live on 28 Nov 2026 against the running stack on branch `review2-final`:
> - 8 services registered in Eureka, plus a 2nd product-service instance.
> - Every request reached its PostgreSQL database: all 6 databases gained rows.
> - One paid order was traced across 3 databases.
> - Live checks: 76/76 end-to-end, 65/65 edge cases, 43/43 refund, 33/33 demo steps with an expected status.
> - Failover: **2,454/2,454** requests succeeded with 10 parallel clients while one product instance was killed; the restarted instance rejoined in about 2 s.
> - Maven: **343 tests, 0 failures** (337 + 3 correlation-ID tests + 3 order-confirmation email tests).
>
> Plan for about **20–25 minutes**. Each part says what to click or run, what the reviewer should see, and which rubric it earns.

---

## 0. The night before (10 minutes)

| # | Do | Check |
|---|---|---|
| 1 | Make sure PostgreSQL is running | `localhost:5432` accepts connections |
| 2 | Build: `mvn -f backend\pom.xml install -DskipTests` | `BUILD SUCCESS` |
| 3 | Run all tests once: `mvn -f backend\pom.xml clean test` (with the services stopped) | `Tests run: 343, Failures: 0` |
| 4 | Commit and push, so the GitHub repo `Rohith-vijay/ByteVault`, branch `review2-final`, shows the latest work | `git status` clean |
| 5 | Have open in tabs: Eureka, Swagger, the React app, this file, the Technical Brief PDF and the Swagger Test Report PDF | — |
| 6 | Check that every MOOC certificate ID and percentage in `docs/MOOC_COMPLETION_STATUS.md` matches the real certificate you'll show | — |

---

## 1. Start the platform (before the reviewer arrives, about 4 minutes)

```powershell
powershell -ExecutionPolicy Bypass -File tools\run-services-maven.ps1 -ProductReplica
npm --prefix frontend\customer-portal run dev
```

- Wait until every line shows `[UP]`, then wait **30 seconds more**, because the gateway refreshes its Eureka view.
- Quick self-check: `node tools\e2e-swagger-workflow.js` should print `RESULT: 76/76 checks passed`.

---

## 2. Demo script

### Part A — Architecture in 60 seconds (Rubric 1)
Show page 2 of `docs/ByteVault_Technical_Brief.pdf` and say:
> "Seven Spring Boot microservices, each with its own PostgreSQL database. Eureka handles discovery. A Spring Cloud Gateway is the only entry point. Services talk to each other over OpenFeign, and the Transactional Outbox gives us reliability without a message broker."

### Part B — Service discovery and load balancing (Rubrics 1 and 3)
1. Open **http://localhost:8761**. Show the 8 applications, with PRODUCT-SERVICE listed as **2 instances** (`:8084` and `:8085`).
2. Run:
   ```powershell
   1..10 | % { (Invoke-WebRequest -UseBasicParsing http://localhost:8080/api/v1/products).StatusCode }
   ```
   Then show both logs: `logs\mvn-product-service.log` and `logs\mvn-product-service-2.log` both contain `handled by instance on port`. The calls alternate between the instances.
3. Say: *"The gateway routes `lb://product-service` through Eureka using client-side round-robin."*

### Part C — Configuration and error handling (Rubric 1)
- Open `backend/order-service/src/main/resources/application.properties`. Point out the `${ENV:default}` placeholders and `spring.config.import` of `.env`: 12-factor configuration, with no secrets in code.
- In Swagger, run `GET /api/v1/products/11111111-2222-3333-4444-555555555555` → **404**. Run `GET /api/v1/orders/not-a-uuid` → **400**. Both come back in the same JSON envelope.

### Part D — JWT security (Rubric 2) · Swagger: **1. Identity Service**
Open **http://localhost:8080/swagger-ui.html**.

| Step | Do | Expected |
|---|---|---|
| D1 | `POST /api/v1/auth/register` `{"email":"alice.demo@example.com","password":"Alice@123","fullName":"Alice","role":"CUSTOMER"}` | 200, with a token |
| D2 | Send the same request again | **409** duplicate |
| D3 | `POST /auth/register` with `"role":"ADMIN"` | **403**: nobody can self-register as admin |
| D4 | `POST /auth/login` with the D1 credentials | 200. Copy `data.token`, click **Authorize**, and paste it without the word `Bearer` |
| D5 | Paste the token at jwt.io | Shows the claims `sub`, `id`, `role`, `exp` (15 minutes) |
| D6 | `POST /auth/login` with a wrong password | **401** |
| D7 | `POST /auth/refresh` with `data.refreshToken` | 200 with a new token. Using the old refresh token again → rejected (rotation) |
| D8 | **Authorize → Logout**, then call `GET /api/v1/orders/my` (Order Service) | **401** |
| D9 | Log in as `customer@bytevault.com`, then call `GET /api/v1/orders/admin` | **403** (role-based access) |

### Part E — Gateway perimeter (Rubric 3)
Run in a terminal:
```powershell
curl.exe -s http://localhost:8087/api/v1/orders/my -H "X-User-Roles: ROLE_ADMIN"
curl.exe -s http://localhost:8080/api/v1/orders/internal/x/vendor-breakdown -H "Authorization: Bearer <token>"
```
Both return **403**:
- The first call bypasses the gateway, so it has no gateway secret.
- The second is an internal route, which the gateway blocks.

Say: *"The gateway strips any identity headers the client sends, injects verified ones from the JWT, and every service rejects traffic that didn't come through the gateway."*

### Part F — Full purchase across services and databases (Rubrics 1, 3, 4)
Use the React app at **http://localhost:5173**. If anything misbehaves, use the Swagger steps 4–9 in `docs/E2E_SWAGGER_WORKFLOW_GUIDE.md` instead.
1. Log in as the **admin** and approve the pending vendor (or use the seeded `vendor@bytevault.com`).
2. Log in as the **vendor** and publish a DIGITAL product with a price.
3. Log in as the **customer**: add the product to the cart, check out, and pay. The sandbox simulator handles the payment, and the order shows **PAID**.
4. Open My Library: an entitlement appears. Click **Download**: the file downloads through an HMAC-signed link.
5. Copy that download URL, change one character of `signature=`, and open it → **403**.
6. Log in as the **vendor** and open earnings: **90%** of the price.

**Prove the data reached the databases.** Run this in a terminal; it asks for the DB password:
```powershell
& "C:\Program Files\PostgreSQL\13\bin\psql.exe" -U postgres -h localhost -d order_db -c "select order_number,status,total_amount from orders order by created_at desc limit 1" -c "select event_type,status,retry_count from outbox_events order by created_at desc limit 1"
& "C:\Program Files\PostgreSQL\13\bin\psql.exe" -U postgres -h localhost -d payment_db -c "select gross_amount,platform_fee,net_amount,status from vendor_ledger order by created_at desc limit 1"
& "C:\Program Files\PostgreSQL\13\bin\psql.exe" -U postgres -h localhost -d fulfillment_db -c "select product_id,status from entitlements order by created_at desc limit 1"
```
In today's verification run, one order showed all of these at once:

| Database | Result |
|---|---|
| order_db | Order PAID, outbox event PUBLISHED with 0 retries |
| payment_db | Payment SUCCESS, order sync SYNCED; ledger gross 199.00, fee 19.90, vendor net 179.10 |
| fulfillment_db | Entitlement ACTIVE |

All of it was written within 70 ms, across 4 services.

### Part G — New feature: refunds (Rubrics 3, 4)
The full script is in `docs/REFUND_FEATURE_DEMO.md`.
1. Admin → **Payments & Refunds** tab → pick the paid order → refund **₹50** (partial).
   - The payment becomes PARTIALLY_REFUNDED.
   - The order stays PAID, and the download still works.
   - The vendor's net earnings drop proportionally.
2. Refund the rest.
   - The payment becomes REFUNDED and the order becomes CANCELLED.
   - The customer's download now returns **403** (license revoked).
   - The vendor ledger shows REFUNDED.
3. Try to refund again → **400**, "already fully refunded".
4. As the customer, try to cancel a PAID order → **400**: paid orders must be refunded instead.

### Part H — Resilience (Rubric 3)
1. **Circuit breaker:** open http://localhost:8087/actuator/health and show `circuitBreakers: UP`. Explain: *"If product-service fails 50% of 10 calls, the breaker opens for 15 seconds and orders fail fast with 503."*
2. **Outbox recovery** (optional, about 2 minutes): stop fulfillment-service, then buy a product. The order is still PAID, and `outbox_events` shows PENDING with a growing `retry_count`. Start the service again:
   ```powershell
   powershell -ExecutionPolicy Bypass -File tools\run-services-maven.ps1 -Only fulfillment-service
   ```
   Within a few seconds the event becomes PUBLISHED and the entitlement appears. Script: `verify_7b_outbox_retry.ps1`.

### Part I — Testing (Rubric 4)
1. Show the end of `mvn test`: **343 tests, 0 failures**, across 15 modules.
2. Open one example of each kind of test:

   | Kind | Example |
   |---|---|
   | Unit | `OrderCancellationRulesTest` (parameterized) |
   | Repository | `OrderRepositoryJpaTest` (`@DataJpaTest`) |
   | Web layer | `ErrorHandlingAndEnvelopeWebTest` (MockMvc) |
   | Contract | `PaymentOrderContractTest` (WireMock) |
   | Resilience | `ProductCatalogClientCircuitBreakerTest` |
   | Security | `GatewayEdgeHardeningTest` |

3. Run live, takes about 20 seconds: `node tools\edge-case-tests.js` → **65/65**.
4. Open `docs/ByteVault_Swagger_Test_Report.pdf`: all 184 live checks, with evidence.

### Part J — MOOCs (Rubric 5)
Show the certificates and the LMS submission proof. Don't rely on the markdown table alone.

---

## 3. Known issues found in today's verification

Know these in case a reviewer probes:

| # | Issue | Impact | What to say |
|---|---|---|---|
| 1 | **Fixed (29 Nov):** a GET in flight when an instance died returned 500 ("Connection reset"). The gateway now retries GET/HEAD on any I/O error; writes still retry only on "connection refused". Sequential failover: **60/60**. | — | "Reads are idempotent, so we retry them on any connection failure. Writes are retried only if they never reached a server." |
| 1b | **Fixed (29 Nov): failover under concurrent load.** The gateway load balancer now probes every instance's `/actuator/health/liveness` every 2 s and routes only to live ones. Before: 111 of 1,356 requests failed after a kill. After: **2,454/2,454** succeeded. | Failover is safe to demo, even under load. | "Eureka can take ~40 s to drop a dead instance, so the gateway health-checks instances itself every 2 seconds. Liveness only means 'process up', so a slow database or mail server never removes a healthy instance." |
| 2 | **Fixed (29 Nov):** the correlation ID broke on the order → fulfillment hop. order-service now forwards `X-Correlation-ID`, and outbox retries restore the original purchase's ID. Verified live: one ID across payment → order → fulfillment. | — | Grep one ID across `logs\mvn-*.log` to show the whole purchase. |
| 2b | **Fixed (29 Nov): order-confirmation emails.** order-service now registers the shared `NotificationClient`, with a 1 s connect / 2 s read timeout. The email goes out once: right away if fulfillment succeeds, otherwise from the outbox retry that completes it. Verified: 4 paid orders → 4 emails, 0 duplicates, and one trace ID across payment → order → fulfillment → notification. | You can show the email request in `logs\mvn-notification-service.log`. | "Emails are best-effort: a notification failure is logged and never blocks the payment." |
| 3 | `docs/rubric-matrix.md` and the FAQ in `REVIEW_2_EVALUATION_REPORT.md` are stale: 295 tests, 5-minute links, ~8.5-minute outbox window, no circuit breaker. | A reviewer reading them sees wrong numbers. | Current truth: 343 tests, 15-minute links, ~68-minute outbox window, a circuit breaker on product lookups. |
| 4 | `config-server` builds and runs, but services don't read from it. Config comes from `.properties` + `.env`. | Possible question under Rubric 1, "configuration". | "We chose 12-factor environment config for a single-host deployment. The config server is wired to Eureka and ready to adopt." |
| 5 | `GET http://localhost:8080/actuator/health` on the **gateway** returns 404. Every service now has `/actuator/health` (UP) and `/actuator/health/liveness`. | Don't click the gateway one in the demo. | Use a service's health endpoint (e.g. `:8087/actuator/health`) and the Eureka dashboard. |
| 6 | `REVIEW_2_RUBRIC_AUDIT.md` names rubric 5 "Implementation of Review 1 tasks"; the evaluation report names it "MOOCs". | Uncertainty about what will be graded. | Check the official rubric sheet and prepare both. |
