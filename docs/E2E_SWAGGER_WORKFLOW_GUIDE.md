# ByteVault Media — End-to-End Run & Swagger Verification Guide

_Verified live on 2026-11-28: all services started with **Maven only**. The full workflow below passed **76/76 checks** through the API Gateway (including load balancing across 2 product-service instances). All Spring configuration is in `application.properties`, and was spot-checked by clicking through Swagger UI and the React customer portal._
_Machine-generated evidence: [`docs/evidence/E2E_SWAGGER_WORKFLOW_RESULTS.md`](evidence/E2E_SWAGGER_WORKFLOW_RESULTS.md)_

---

## Part A — Run everything with Maven

### A1. One-time prerequisites
| Requirement | Check |
|---|---|
| JDK 21, Maven 3.9+, Node 18+ | `java -version`, `mvn -v`, `node -v` |
| PostgreSQL running on `localhost:5432` | databases `identity_db, product_db, cart_db, order_db, payment_db, fulfillment_db, notification_db` (and optionally `inventory_db, shipping_db, warehouse_db, support_db`) |
| `.env` in the repo root | copy `.env.example` → `.env`, then set `DB_PASSWORD`, `JWT_SECRET`, `GATEWAY_SECRET`, `ADMIN_PASSWORD` |

```powershell
mvn -f backend\pom.xml install -DskipTests
```
This builds all 15 modules and installs `common-library` into your local Maven repository, which `-pl <service> spring-boot:run` needs. Re-run it after any code change in `common-library`.

### A2. Start the platform (one command)
```powershell
powershell -ExecutionPolicy Bypass -File tools\run-services-maven.ps1
```
The script loads `.env` and runs `mvn spring-boot:run` for each service in dependency order. It waits for each service's `Started …Application` log line before starting the next, and writes logs to `logs\mvn-<service>.log`. A full start takes about 3–4 minutes.

| Order | Module | Port | Started with |
|---|---|---|---|
| 1 | discovery-server (Eureka) | 8761 | `mvn -f backend\pom.xml -pl discovery-server spring-boot:run` |
| 2 | identity-service | 8081 | `mvn -f backend\pom.xml -pl identity-service spring-boot:run` |
| 3 | product-service | 8084 | `mvn -f backend\pom.xml -pl product-service spring-boot:run` |
| 4 | cart-service | 8086 | `mvn -f backend\pom.xml -pl cart-service spring-boot:run` |
| 5 | order-service | 8087 | `mvn -f backend\pom.xml -pl order-service spring-boot:run` |
| 6 | payment-service | 8091 | `mvn -f backend\pom.xml -pl payment-service spring-boot:run` |
| 7 | fulfillment-service | 8088 | `mvn -f backend\pom.xml -pl fulfillment-service spring-boot:run` |
| 8 | notification-service | 8090 | `mvn -f backend\pom.xml -pl notification-service spring-boot:run` |
| 9 | api-gateway | 8080 | `mvn -f backend\pom.xml -pl api-gateway spring-boot:run` |

Optional modules, all verified to start under Maven:

| Module | Port | Notes |
|---|---|---|
| config-server | 8888 | Registers with Eureka |
| inventory-service | 8085 | Disabled by the digital-only policy; Eureka client off (`eureka.client.enabled: false`) |
| shipping-service | 8089 | Same as inventory-service |
| warehouse-service | 8092 | Same as inventory-service |
| support-service | 8093 | Registers with Eureka |

Start them with `-IncludePhysical`, or with `-Only <module>` for a single one.

**Load-balancing demo (rubric: API Gateway & Service Integration):** add `-ProductReplica` to start a second `product-service` on **:8085**. Eureka then lists two `PRODUCT-SERVICE` instances, and the gateway's `lb://product-service` route alternates between them. Each instance logs `handled by instance on port: <port>` in `logs\mvn-product-service.log` / `logs\mvn-product-service-2.log`. In the verified run, 10 calls split **5 / 5**. Don't combine this with `-IncludePhysical`, because inventory-service also uses :8085.

```powershell
powershell -ExecutionPolicy Bypass -File tools
un-services-maven.ps1 -ProductReplica
```

**If you start services by hand in separate terminals**, load `.env` first (the services read `DB_PASSWORD`, `JWT_SECRET` and `GATEWAY_SECRET` from the environment):
```powershell
Get-Content .env | ForEach-Object { if ($_ -match '^\s*([^#=]+?)\s*=\s*(.*)$') { Set-Item "env:$($matches[1])" $matches[2] } }
```

**Stop everything:**
```powershell
powershell -ExecutionPolicy Bypass -File tools\stop-services-maven.ps1
```

**Frontend (optional):**
```powershell
npm --prefix frontend\customer-portal run dev
```
Then open http://localhost:5173. It calls the gateway at `:8080` and has been verified to log in against the live backend.

### A3. Sanity checks before the review
| What | URL | Expect |
|---|---|---|
| Eureka dashboard | http://localhost:8761 | 8 applications: API-GATEWAY, IDENTITY, PRODUCT, CART, ORDER, PAYMENT, FULFILLMENT, NOTIFICATION |
| Swagger UI | http://localhost:8080/swagger-ui.html | "Select a definition" lists 7 services |
| Automated run | `node tools\e2e-swagger-workflow.js` | `RESULT: 76/76 checks passed` (74 without `-ProductReplica`) |

> Wait about 30 seconds after the gateway starts before using Swagger. The gateway refreshes its Eureka view every ~30 s, so a service that just registered can briefly return `503`.

### A4. What was fixed to make this work
| Problem seen | Fix |
|---|---|
| Every service died at startup with `Unable to establish loopback connection / Invalid argument: connect`. JDK 21 on Windows creates an AF_UNIX socket in the temp dir for NIO, and that fails on this machine. | `-Djdk.net.unixdomain.tmpdir=<module>/target` is set by default for `spring-boot:run` (parent `pom.xml`) and in `start-active-stack.js`, `start-stack.js`, `tools/start-service.ps1` and `tools/start-fulfillment.js`. |
| JVM crashes (`backend/hs_err_pid*.log`) with 10 services on 16 GB | Default heap caps for `spring-boot:run` (`-Xmx300m`, SerialGC, C1 only); the Maven launcher JVM is capped via `MAVEN_OPTS`. |
| Tampered download link returned **500** instead of 403 | `ApiResponseAdvice` now skips `ResponseEntity<Resource>` bodies and reports the real HTTP status in the envelope. |

---

## Part B — Swagger walkthrough (what to show reviewers)

Open **http://localhost:8080/swagger-ui.html**. The **Servers** dropdown is already set to `http://localhost:8080 - API Gateway`, so every "Try it out" goes **through the gateway**. Use **Select a definition** (top right) to switch between services.

**Seeded demo accounts** (created at startup by `DataSeeder`):

| Role | Email | Password |
|---|---|---|
| ADMIN | `admin@bytevault.com` | the `ADMIN_PASSWORD` value in `.env` |
| CUSTOMER | `customer@bytevault.com` | `CustomerPass123!` |
| VENDOR (approved) | `vendor@bytevault.com` | `VendorPass123!` |

**How to authorize in Swagger:** run `POST /api/v1/auth/login`, copy `data.token` from the response, click **Authorize** (padlock), paste the token **without** the word `Bearer`, then click **Authorize** and **Close**. To switch user, log in as someone else, click **Authorize → Logout**, and paste the new token.

> Every response uses the standard envelope `{ "success", "message", "data", "timestamp", "status" }`. The token is at `data.token`.
> Some operations show `X-User-Id` / `X-User-Roles` header fields. **Leave them empty**: the gateway sets them from the verified JWT and strips any value a client sends.

### Step 1 — Service discovery & load balancing (rubrics 1 & 3)
1. Open http://localhost:8761 and show all services registered with their instance IDs and ports. With `-ProductReplica`, PRODUCT-SERVICE shows **2 instances** (8084 and 8085).
1a. Execute `GET /api/v1/products` several times in Swagger, then show both product logs: the requests alternate between the 8084 and 8085 instances.
2. In Swagger, switch definitions: each service's spec is fetched through the gateway at `/v3/api-docs/<service>`, which is routed `lb://<service>` via Eureka.

### Step 2 — Registration & authentication (rubric 3) · definition **1. Identity Service**
| # | Operation | Body / input | Expected |
|---|---|---|---|
| 2.1 | `POST /api/v1/auth/register` | `{"email":"alice@example.com","password":"Alice@123","fullName":"Alice","role":"CUSTOMER"}` | **200** with `data.token`, `data.role = CUSTOMER` |
| 2.2 | same call again | same body | **409 Conflict** (duplicate email) |
| 2.3 | `POST /api/v1/auth/register` | `{"email":"bad","password":"1"}` | **400** with field errors in `errors` |
| 2.4 | `POST /api/v1/auth/register` | `{"email":"x@example.com","password":"Xx@12345","role":"ADMIN"}` | **403**: nobody can self-register as ADMIN |
| 2.5 | `POST /api/v1/auth/login` | `{"email":"alice@example.com","password":"Alice@123"}` | **200** with JWT (HS256, 15 min) and refresh token. Click **Authorize** with it. |
| 2.6 | `POST /api/v1/auth/login` | wrong password | **401** |
| 2.7 | `POST /api/v1/auth/refresh` | `{"refreshToken":"<data.refreshToken from 2.5>"}` | **200** with a new access token |
| 2.8 | `GET /api/v1/users/me` | (authorized) | **200** profile |

### Step 3 — Security perimeter (rubric 3)
| # | Action | Expected |
|---|---|---|
| 3.1 | **Authorize → Logout**, then `GET /api/v1/orders/my` (Order Service) | **401** Missing or invalid token |
| 3.2 | Authorized as a CUSTOMER: `GET /api/v1/orders/admin` | **403** (RBAC via `@PreAuthorize("hasRole('ADMIN')")`) |
| 3.3 | Terminal: `curl http://localhost:8087/api/v1/orders/my -H "X-User-Roles: ROLE_ADMIN"` | **403**: services reject calls that bypass the gateway (no `X-Gateway-Secret`) |
| 3.4 | Terminal: `curl http://localhost:8080/api/v1/orders/internal/x/vendor-breakdown -H "Authorization: Bearer <token>"` | **403**: internal routes are blocked at the edge |

### Step 4 — Vendor onboarding (rubrics 2 & 3)
| # | As | Operation | Body | Expected |
|---|---|---|---|---|
| 4.1 | – | `POST /api/v1/auth/register` | `{"email":"bob.vendor@example.com","password":"Vendor@123","fullName":"Bob","role":"VENDOR","storeName":"Bob's Blueprints","supportEmail":"bob.vendor@example.com"}` | **200**, role VENDOR (status PENDING) |
| 4.2 | Bob | `POST /api/v1/products/vendor` (Product Service) | any product | **403** vendor not approved yet |
| 4.3 | ADMIN | `GET /api/v1/admin/vendors/pending` | – | **200**. Copy Bob's **`id`** (the vendor *profile* ID, **not** `userId`). |
| 4.4 | ADMIN | `POST /api/v1/admin/vendors/{id}/approve` | path `id` from 4.3 | **200**, `data.status = APPROVED` |

### Step 5 — Product & category CRUD (rubrics 2 & 4) · definition **2. Product Service**
| # | As | Operation | Body | Expected |
|---|---|---|---|---|
| 5.1 | ADMIN | `POST /api/v1/categories` | `{"name":"E-Books","description":"Digital books"}` | **201** with `data.id` |
| 5.2 | Bob | `POST /api/v1/products/vendor?publish=true` | `{"name":"Spring Microservices Handbook","description":"PDF guide","price":149,"currency":"INR","productType":"DIGITAL","categoryId":<5.1 id>}` | **201** with `status = PUBLISHED`. Copy `data.id`. |
| 5.3 | Bob | `POST /api/v1/products/vendor` | `{"name":"No price","productType":"DIGITAL"}` | **400** validation |
| 5.4 | Bob | `PUT /api/v1/products/vendor/{id}` | same as 5.2 with a new description | **200** |
| 5.5 | ADMIN | `POST /api/v1/products/{id}/assets` | multipart `file` (any small file) | **200**: the downloadable asset is attached |
| 5.6 | anyone | `GET /api/v1/products/{id}` and `GET /api/v1/products` | – | **200**: the public catalog needs no token |

### Step 6 — Cart · definition **4. Cart Service** (as Alice)
| # | Operation | Body | Expected |
|---|---|---|---|
| 6.1 | `POST /api/v1/cart/items` | `{"productId":"<5.2 id>","quantity":1}` | **200** |
| 6.2 | `PUT /api/v1/cart/items/{productId}?quantity=2` | – | **400**: digital items are limited to quantity 1 |
| 6.3 | `GET /api/v1/cart` | – | **200** with the item and its price (priced from product-service via Feign) |
| 6.4 | `DELETE /api/v1/cart/items/{productId}`, then add it again | – | **200** |

### Step 7 — Order · definition **3. Order Service** (as Alice)
| # | Operation | Body | Expected |
|---|---|---|---|
| 7.1 | `POST /api/v1/orders` | `{"items":[{"productId":"<5.2 id>","quantity":1}],"customerEmail":"alice@example.com","customerName":"Alice"}` | **200**, `status = PENDING`, `totalAmount` priced **server-side**. Copy `data.id` and `data.totalAmount`. |
| 7.2 | `POST /api/v1/orders` | `{"items":[]}` | **400** |
| 7.3 | `GET /api/v1/orders/{id}` | – | **200** (as the owner). As Bob → **403** (ownership check). |
| 7.4 | `GET /api/v1/orders/not-a-uuid` | – | **400** invalid parameter |

### Step 8 — Payment (Razorpay sandbox) · definition **5. Payment Service** (as Alice)
| # | Operation | Body | Expected |
|---|---|---|---|
| 8.1 | `POST /api/v1/payments/create-order` | `{"amount":<totalAmount>,"currency":"INR","receipt":"<order id>"}` | **200** with `data.orderId = order_mock_…` |
| 8.2 | `POST /api/v1/payments/verify` | `{"razorpayOrderId":"<8.1 orderId>","razorpayPaymentId":"pay_demo_1","razorpaySignature":"sandbox","dbOrderId":"<order id>","amount":<totalAmount>}` | **200**, `status = SUCCESS` |
| 8.3 | repeat 8.2 | – | **200**, idempotent ("already verified") |
| 8.4 | Order Service `GET /api/v1/orders/{id}` | – | `status = PAID`: payment-service called order-service `/internal/{id}/mark-paid` through Eureka/Feign, and order-service wrote an **outbox** event in the same transaction |

### Step 9 — Fulfillment & secure download · definition **6. Fulfillment Service** (as Alice)
| # | Operation | Expected |
|---|---|---|
| 9.1 | `GET /api/v1/entitlements` | **200** with an ACTIVE entitlement for the product, created by the outbox publisher → fulfillment (allow a few seconds) |
| 9.2 | `GET /api/v1/downloads/{productId}` | **200** with `data.downloadUrl` (HMAC-SHA256 signed, expiring) |
| 9.3 | Open `downloadUrl` in the browser | The file downloads |
| 9.4 | Change one character of `signature=` in the URL | **403** |
| 9.5 | As Bob: `GET /api/v1/downloads/{productId}` | **403** (no entitlement) |

### Step 10 — Vendor earnings (90/10 split)
| # | As | Operation | Expected |
|---|---|---|---|
| 10.1 | Bob | Payment `GET /api/v1/payments/vendor/earnings` | `netEarnings` = 90% of the sale |
| 10.2 | Bob | Order `GET /api/v1/orders/vendor/my-sales` | The sale is listed |
| 10.3 | Bob | `GET /api/v1/payments/vendor/earnings?vendorId=<someone else>` | **403** |

### Step 11 — Admin oversight & refund
| # | As | Operation | Body | Expected |
|---|---|---|---|---|
| 11.1 | ADMIN | `GET /api/v1/orders/admin`, `GET /api/v1/payments/admin/all` | – | **200** |
| 11.2 | Alice | `POST /api/v1/payments/refund` | `{"orderId":"<id>","amount":<total>,"reason":"test"}` | **403** (admin only) |
| 11.3 | ADMIN | `POST /api/v1/payments/refund` | same body | **200**. The order becomes CANCELLED, the entitlement is revoked and the ledger is reversed. |
| 11.4 | Alice | `GET /api/v1/downloads/{productId}` | – | **403/404**: access is gone |

### Step 12 — Error handling (rubric 2)
| Action | Expected |
|---|---|
| `POST /api/v1/orders` with a malformed JSON body | **400** "Malformed or missing request body" |
| `DELETE /api/v1/orders/{id}` (no such mapping) | **405** |
| `GET /api/v1/products/11111111-2222-3333-4444-555555555555` | **404** |
| Any unexpected server error | **500** with a generic message plus the correlation ID; no stack trace or SQL is returned |

---

## Part C — Request flow, what to say while demoing

```
Swagger UI (8080) ──► API Gateway: CORS → rate limit → block /internal & download-url → verify JWT
                       → strip spoofed X-User-* headers → add X-User-Id/Roles/Email + X-Gateway-Secret + X-Correlation-ID
                       → route lb://<service> (Eureka)
                              │
                              ▼
                       Service: DownstreamSecurityFilter checks X-Gateway-Secret → Spring Security context
                       → @PreAuthorize role check → controller (@Valid) → service (@Transactional) → JPA → PostgreSQL
                       → ApiResponse envelope / GlobalExceptionHandler status mapping
```

---

## Part D — Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `503 Service Unavailable` from Swagger right after startup | The gateway's Eureka cache hasn't refreshed yet. Wait 30 s and retry. |
| Calls through the gateway hang/time out after the laptop changes Wi-Fi or gets a new IP | Fixed: every service registers in Eureka as `localhost` (`eureka.instance.hostname=${EUREKA_INSTANCE_HOSTNAME:localhost}`), so routing doesn't depend on the network IP |
| `Unable to establish loopback connection` | Start services through Maven or the provided scripts, which set `jdk.net.unixdomain.tmpdir`. If you use an IDE run configuration, add `-Djdk.net.unixdomain.tmpdir=<project>\backend\<module>\target` to its VM options. |
| `SCRAM-based authentication, but no password was provided` | `DB_PASSWORD` isn't in the environment. Use the launcher or load `.env` (see A2). |
| `401` in Swagger after ~15 minutes | The access token expired. Use `/auth/refresh` or log in again, then re-Authorize. |
| Approving a vendor returns 404 | You used `userId`. Use the `id` from `/admin/vendors/pending`. |
| JVM crash / `hs_err_pid*.log` | Too little free RAM. Keep the physical services off, or start fewer services. |
