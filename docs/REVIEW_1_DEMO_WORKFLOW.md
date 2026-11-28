# ByteVault Media — Review 1 Demo: How to Run & How to Check Every Rubric Item

_One document for the review. Part A gets everything running (~5 min). Part B walks through each Review 1 rubric row with exactly what to open, click, run and expect. Everything here was executed and verified on 2026-11-28._

---

## Part A — Run the project

### A1. Prerequisites (check once)
```powershell
java -version
```
```powershell
mvn -v
```
```powershell
node -v
```
- JDK 21, Maven 3.9+ and Node 18+ are required.
- PostgreSQL must be running on `localhost:5432` with these databases: `identity_db`, `product_db`, `cart_db`, `order_db`, `payment_db`, `fulfillment_db`, `notification_db`.
- `.env` must exist in the repo root. Copy it from `.env.example` and set `DB_PASSWORD`, `JWT_SECRET`, `GATEWAY_SECRET` and `ADMIN_PASSWORD`.

### A2. Build (once, and after code changes)
```powershell
mvn -f backend\pom.xml clean install
```
Expect `BUILD SUCCESS` and **337 tests, 0 failures**. Add `-DskipTests` for a faster build.

### A3. Start all services (Maven)
```powershell
powershell -ExecutionPolicy Bypass -File tools\run-services-maven.ps1 -ProductReplica
```
Each service starts with `mvn -pl <service> spring-boot:run`, in order: Eureka → identity → product → cart → order → payment → fulfillment → notification → product #2 → gateway. It prints `[UP] <service>` for each one. Logs go to `logs\mvn-<service>.log`.

| Service | Port | Service | Port |
|---|---|---|---|
| Eureka (discovery-server) | 8761 | order-service | 8087 |
| **API Gateway + Swagger** | **8080** | payment-service | 8091 |
| identity-service | 8081 | fulfillment-service | 8088 |
| product-service (#1 / #2) | 8084 / 8085 | notification-service | 8090 |
| cart-service | 8086 | | |

**Wait about 30 seconds after `[UP] api-gateway`** so the gateway picks up the Eureka registry.

### A4. Optional: frontend
```powershell
npm --prefix frontend\customer-portal run dev
```
Then open http://localhost:5173 and log in with `customer@bytevault.com` / `CustomerPass123!`.

### A5. Automatic proof run (do this before the reviewers arrive)
```powershell
node tools\e2e-swagger-workflow.js
```
Expect `RESULT: 76/76 checks passed`. It writes `docs\evidence\E2E_SWAGGER_WORKFLOW_RESULTS.md`, which you can show as evidence.

### A6. Stop everything
```powershell
powershell -ExecutionPolicy Bypass -File tools\stop-services-maven.ps1
```

### Demo accounts (seeded on startup)
| Role | Email | Password |
|---|---|---|
| ADMIN | `admin@bytevault.com` | `ADMIN_PASSWORD` from `.env` |
| CUSTOMER | `customer@bytevault.com` | `CustomerPass123!` |
| VENDOR (approved) | `vendor@bytevault.com` | `VendorPass123!` |

### Swagger basics
- Open **http://localhost:8080/swagger-ui.html**.
- Switch between services with **Select a definition** (top right).
- **To authorize:**
  1. Run `POST /api/v1/auth/login`.
  2. Copy `data.token` from the response.
  3. Click **Authorize**, paste the token (without `Bearer`), click **Authorize**, then **Close**.
- Leave any `X-User-Id` / `X-User-Roles` header fields **empty**. The gateway fills them from the token.

---

## Part B — Rubric-by-rubric checks

### Rubric 1 — Microservices Design & Service Discovery

| # | Do this | Expect / what to say |
|---|---|---|
| 1.1 | Open **http://localhost:8761** (Eureka dashboard) | 8 applications UP: API-GATEWAY, IDENTITY, PRODUCT (**2 instances**: `localhost:product-service:8084` and `:8085`), CART, ORDER, PAYMENT, FULFILLMENT, NOTIFICATION. Point out: each bounded context is a separate Spring Boot service with its own database. |
| 1.2 | Show `backend\pom.xml` → `<modules>` | 15 Maven modules: `common-library`, `discovery-server`, `config-server`, `api-gateway` and the domain services |
| 1.3 | Show `backend\discovery-server\...\DiscoveryServerApplication.java` (`@EnableEurekaServer`) and any service's `@EnableDiscoveryClient` | Eureka server and clients |
| 1.4 | Show `backend\api-gateway\src\main\resources\application.properties` | `spring.cloud.gateway.routes[n].uri=lb://<service>`: routing by **service name** through Eureka, not hardcoded hosts |
| 1.5 | **Load balancing:** in Swagger (Product Service), run `GET /api/v1/products` 4–6 times, then open `logs\mvn-product-service.log` and `logs\mvn-product-service-2.log` | Both logs show `handled by instance on port: 8084` / `8085` alternately (verified 5/5 split) |
| 1.6 | Show service-to-service Feign: `backend\order-service\...\client\ProductClient.java` (`@FeignClient(name="product-service")`) | Services call each other by Eureka name |
| 1.7 | **Error handling:** stop one service, e.g. close the product-service window or run `Get-NetTCPConnection -LocalPort 8084 -State Listen \| % { Stop-Process -Id $_.OwningProcess -Force }`, then place an order in Swagger | A clean JSON error instead of a crash; the other product instance keeps serving if `-ProductReplica` is on. Restart it with `powershell -File tools\run-services-maven.ps1` (it skips services that are already up). |
| 1.8 | Show configuration: any `application.properties` | Env-driven config: `${DB_PASSWORD:}`, `${JWT_SECRET:…}`, `${EUREKA_SERVER_URL:…}`; secrets come from `.env`, never from git |

### Rubric 2 — REST API Development & HTTP Methods
All in Swagger.

| # | Method & endpoint (definition) | Body / input | Expect |
|---|---|---|---|
| 2.1 | **POST** `/api/v1/auth/register` (Identity) | `{"email":"alice@example.com","password":"Alice@123","fullName":"Alice","role":"CUSTOMER"}` | **200**, standard envelope `{success, message, data:{token, userId, role}, status}` |
| 2.2 | **GET** `/api/v1/products` (Product, no token) | – | **200**, list |
| 2.3 | **POST** `/api/v1/categories` (as ADMIN) | `{"name":"E-Books","description":"Digital books"}` | **201 Created** |
| 2.4 | **POST** `/api/v1/products/vendor?publish=true` (as VENDOR) | `{"name":"Spring Handbook","description":"PDF","price":149,"currency":"INR","productType":"DIGITAL","categoryId":<id from 2.3>}` | **201 Created**, `status: PUBLISHED`. Copy `id`. |
| 2.5 | **PUT** `/api/v1/products/vendor/{id}` (VENDOR) | same body with a new description | **200** updated |
| 2.6 | **PATCH** `/api/v1/products/{id}/status?status=DEACTIVATED` (ADMIN), then again with `PUBLISHED` | – | **200** status transition |
| 2.7 | **POST** `/api/v1/cart/items` (as Alice) | `{"productId":"<id>","quantity":1}` | **200** |
| 2.8 | **PUT** `/api/v1/cart/items/{productId}?quantity=2` | – | **400**: digital items are capped at quantity 1 (business validation) |
| 2.9 | **DELETE** `/api/v1/cart/items/{productId}` | – | **200** |
| 2.10 | **Validation:** POST `/api/v1/auth/register` | `{"email":"bad","password":"1"}` | **400** with per-field `errors` |
| 2.11 | **Duplicate:** repeat 2.1 | – | **409 Conflict** |
| 2.12 | **Not found:** GET `/api/v1/products/11111111-2222-3333-4444-555555555555` | – | **404** |
| 2.13 | **Bad UUID:** GET `/api/v1/orders/not-a-uuid` (authorized) | – | **400** |
| 2.14 | **Wrong method:** DELETE `/api/v1/orders/{id}` from a terminal: `curl -X DELETE http://localhost:8080/api/v1/orders/<id> -H "Authorization: Bearer <token>"` | – | **405** |

Status codes in use: 200, 201, 400, 401, 403, 404, 405, 409, 415, 502/503 (downstream down), and 500 (generic, no internals leaked). The mapping is in `backend\common-library\...\exception\GlobalExceptionHandler.java`.

### Rubric 3 — Security (JWT, roles, protected endpoints, CORS)

| # | Do this | Expect |
|---|---|---|
| 3.1 | POST `/api/v1/auth/login` with Alice | **200** with `data.token` (JWT) and `data.refreshToken`. Paste the token at **jwt.io**: claims `sub`, `id`, `role`, `exp` = 15 minutes. |
| 3.2 | Login with a wrong password | **401** |
| 3.3 | **Authorize → Logout**, then GET `/api/v1/users/me` | **401** Missing or invalid token |
| 3.4 | Authorize as Alice, then GET `/api/v1/users/me` | **200** |
| 3.5 | As Alice (CUSTOMER), GET `/api/v1/orders/admin` | **403**: role-based access (`@PreAuthorize("hasRole('ADMIN')")`) |
| 3.6 | Register with `"role":"ADMIN"` | **403**: nobody can self-register as ADMIN |
| 3.7 | POST `/api/v1/auth/refresh` with `{"refreshToken":"<from 3.1>"}` | **200** with a new access token (expiry handling) |
| 3.8 | **Vendor approval gate:** register `{"email":"bob@example.com","password":"Vendor@123","role":"VENDOR","storeName":"Bob's Store"}`, then as Bob POST a product | **403** (not approved yet). As ADMIN: GET `/api/v1/admin/vendors/pending`, copy Bob's **`id`** (profile id, **not** userId), POST `/api/v1/admin/vendors/{id}/approve` → **200**. Bob can now create products. |
| 3.9 | **Ownership:** as Bob, GET Alice's `/api/v1/orders/{orderId}` | **403** |
| 3.10 | **Zero-trust (terminal):** `curl http://localhost:8087/api/v1/orders/my` | **403**: services reject any call that skips the gateway (no `X-Gateway-Secret`) |
| 3.11 | **Internal routes (terminal):** `curl http://localhost:8080/api/v1/orders/internal/x/vendor-breakdown -H "Authorization: Bearer <token>"` | **403**: blocked at the gateway |
| 3.12 | **CORS (terminal):** `curl -i -X OPTIONS http://localhost:8080/api/v1/cart -H "Origin: https://evil.example.com" -H "Access-Control-Request-Method: GET"` | **403**. Repeat with `Origin: http://localhost:5173` → **200** with `Access-Control-Allow-Origin: http://localhost:5173`. |

**Code to show:**
- `api-gateway\...\JwtGatewayFilter.java`: verifies the JWT and strips spoofed headers.
- `common-library\...\DownstreamSecurityFilter.java`: gateway-secret check.
- `identity-service\...\JwtService.java`: HS256 signing.
- `SecurityConfig.java` in each service: BCrypt(12), stateless sessions, `@EnableMethodSecurity`.

### Rubric 4 — Database Integration & CRUD
Run the full purchase in Swagger, then show the rows in PostgreSQL.

**Swagger flow (as Alice, after Bob's product exists):**
1. POST `/api/v1/orders` with `{"items":[{"productId":"<id>","quantity":1}],"customerEmail":"alice@example.com"}` → **200** `PENDING`. The total is **priced server-side**. Copy `id` and `totalAmount`.
2. POST `/api/v1/payments/create-order` with `{"amount":<totalAmount>,"currency":"INR","receipt":"<order id>"}` → **200** with `data.orderId = order_mock_…`.
3. POST `/api/v1/payments/verify` with `{"razorpayOrderId":"<order_mock_…>","razorpayPaymentId":"pay_demo_1","razorpaySignature":"sandbox","dbOrderId":"<order id>","amount":<totalAmount>}` → **200** `SUCCESS`.
4. GET `/api/v1/orders/{id}` → `PAID`.
5. GET `/api/v1/entitlements` → `ACTIVE`.
6. GET `/api/v1/downloads/{productId}` → signed URL; open it to download the file.
7. As ADMIN: POST `/api/v1/payments/refund` with `{"orderId":"<id>","amount":<total>,"reason":"demo"}` → **200**. The order becomes `CANCELLED` and the entitlement `REVOKED`.

**Show the data in PostgreSQL** (pgAdmin, or `psql -U postgres -h localhost -d <db>`):

| Database | Query | Shows |
|---|---|---|
| `identity_db` | `select username, role, is_email_verified from auth_credentials order by created_at desc limit 5;` | Registered users and roles; passwords are BCrypt hashes (`select password from auth_credentials limit 1;`) |
| `product_db` | `select name, status, price from products order by created_at desc limit 5;` | Create/update persisted |
| `order_db` | `select o.order_number, o.status, o.total_amount, count(i.id) items from orders o join order_items i on i.order_id=o.id group by o.id order by o.created_at desc limit 5;` | One-to-many Order → OrderItem relationship |
| `order_db` | `select event_type, status, retry_count from outbox_events order by created_at desc limit 5;` | Transactional outbox: `order.paid` → `PUBLISHED` |
| `payment_db` | `select status, amount, order_sync_status from payment_transactions order by created_at desc limit 5;` | Payment lifecycle `SUCCESS` → `REFUNDED` |
| `payment_db` | `select gross_amount, platform_fee, net_amount, refunded_amount, status from vendor_ledger order by created_at desc limit 5;` | **90/10 split**: 149.00 → fee 14.90 → vendor 134.10 |
| `fulfillment_db` | `select status, count(*) from entitlements group by status;` | ACTIVE vs REVOKED after refund |
| `cart_db` | `select c.user_id, i.product_id, i.quantity from carts c join cart_items i on i.cart_id=c.id limit 5;` | Cart → CartItem relationship |

**What to say:**
- **Database per service:** 6 PostgreSQL databases, no shared tables.
- **Spring Data JPA** entities and repositories (`@OneToMany` / `@ManyToOne` with cascade and orphan removal).
- **Derived queries and `@Query`.**
- **`@Transactional`:** the order status change and the outbox insert commit together.
- **Code to show:** `order-service\...\entity\Order.java`, `OrderRepository.java` and `OrderService.markOrderPaid`.

### Rubric 5 — Team Coordination & Code Management

| # | Show | Command |
|---|---|---|
| 5.1 | Contributors and commit counts | `git shortlog -sn --all` |
| 5.2 | Branches | `git branch -a` |
| 5.3 | History and messages | `git log --oneline --graph --all -20` |
| 5.4 | Who owns what | `MEMBER_1_GIT_SCOPE.md` and the GitHub Insights → Contributors page |

**Be honest about this one:** the history is 41 commits from Rohith-vijay and 1 each from Chandini and Ramya. Before the review, each member should commit and push their own module work on their own branch and merge it through a pull request reviewed by a teammate. That's what earns marks for "branch management, conflict resolution and individual contributions". Also commit today's fixes so the GitHub history reflects the current code.

---

## Part C — Troubleshooting

| Symptom | Fix |
|---|---|
| Swagger shows `503`, or calls hang right after startup | Wait 30 s for the gateway to refresh from Eureka |
| Calls through the gateway time out after switching Wi-Fi | Fixed: services now register as `localhost` (`eureka.instance.hostname`). If you're on an older build, restart the services. |
| `Unable to establish loopback connection` | Start with Maven or the scripts. In an IDE, add `-Djdk.net.unixdomain.tmpdir=<project>\backend\<module>\target` to VM options. |
| `SCRAM-based authentication, but no password was provided` | `.env` isn't loaded. Use the launcher script. |
| `401` after ~15 minutes | The JWT expired. Log in again (or use `/auth/refresh`) and re-Authorize. |
| Approve vendor returns 404 | Use the `id` from `/admin/vendors/pending`, not `userId` |
| JVM crash / `hs_err_pid*.log` | Low RAM. Close other apps, or start without `-ProductReplica`. |
