# E2E Swagger Workflow — Execution Results

- Executed: 2026-11-28T14:58:59.725Z
- Gateway: `http://localhost:8080` (every call goes through the gateway, as Swagger UI does)
- Run id: `mx0jcms5`
- **Result: 76/76 checks passed**


## 0. Platform: discovery & Swagger

| Result | Check | Method | Path | Expected | Actual | Note |
|---|---|---|---|---|---|---|
| PASS | Eureka registry lists registered services | GET | `http://localhost:8761/eureka/apps` | 200 | 200 | API-GATEWAY, CART-SERVICE, FULFILLMENT-SERVICE, IDENTITY-SERVICE, NOTIFICATION-SERVICE, ORDER-SERVICE, PAYMENT-SERVICE, PRODUCT-SERVICE |
| PASS | Swagger UI page served by gateway | GET | `/swagger-ui.html` | 200/302 | 302 |  |
| PASS | OpenAPI spec: identity-service (via gateway) | GET | `/v3/api-docs/identity-service` | 200 | 200 |  |
| PASS | OpenAPI spec: product-service (via gateway) | GET | `/v3/api-docs/product-service` | 200 | 200 |  |
| PASS | OpenAPI spec: order-service (via gateway) | GET | `/v3/api-docs/order-service` | 200 | 200 |  |
| PASS | OpenAPI spec: cart-service (via gateway) | GET | `/v3/api-docs/cart-service` | 200 | 200 |  |
| PASS | OpenAPI spec: payment-service (via gateway) | GET | `/v3/api-docs/payment-service` | 200 | 200 |  |
| PASS | OpenAPI spec: fulfillment-service (via gateway) | GET | `/v3/api-docs/fulfillment-service` | 200 | 200 |  |
| PASS | OpenAPI spec: notification-service (via gateway) | GET | `/v3/api-docs/notification-service` | 200 | 200 |  |

## 1. Public catalog (no token)

| Result | Check | Method | Path | Expected | Actual | Note |
|---|---|---|---|---|---|---|
| PASS | List published products (anonymous) | GET | `/api/v1/products` | 200 | 200 |  |
| PASS | List categories (anonymous) | GET | `/api/v1/categories` | 200 | 200 |  |

## 1b. Gateway load balancing (lb://product-service, 2 instances)

| Result | Check | Method | Path | Expected | Actual | Note |
|---|---|---|---|---|---|---|
| PASS | Eureka shows 2 PRODUCT-SERVICE instances | GET | `http://localhost:8761/eureka/apps` | >=2 | 2 | localhost:product-service:8084, localhost:product-service:8085 |
| PASS | 10 gateway calls spread across both instances (round robin) | GET | `/api/v1/products` | both > 0 | 8084:5 8085:5 |  |

## 2. Registration & authentication (identity-service)

| Result | Check | Method | Path | Expected | Actual | Note |
|---|---|---|---|---|---|---|
| PASS | Register CUSTOMER | POST | `/api/v1/auth/register` | 200 | 200 |  |
| PASS | Register duplicate email -> 409 Conflict | POST | `/api/v1/auth/register` | 409 | 409 |  |
| PASS | Register invalid email -> 400 validation | POST | `/api/v1/auth/register` | 400 | 400 |  |
| PASS | Register as ADMIN is refused (privilege escalation) | POST | `/api/v1/auth/register` | 200/400/403 | 403 |  |
| PASS | Login CUSTOMER -> JWT | POST | `/api/v1/auth/login` | 200 | 200 |  |
| PASS | Login wrong password -> 401 | POST | `/api/v1/auth/login` | 401 | 401 |  |
| PASS | Refresh token -> new access token | POST | `/api/v1/auth/refresh` | 200 | 200 |  |
| PASS | GET /users/me with token | GET | `/api/v1/users/me` | 200 | 200 |  |

## 3. Security perimeter (gateway + zero-trust services)

| Result | Check | Method | Path | Expected | Actual | Note |
|---|---|---|---|---|---|---|
| PASS | Protected route without token -> 401 | GET | `/api/v1/orders/my` | 401 | 401 |  |
| PASS | Protected route with forged token -> 401 | GET | `/api/v1/orders/my` | 401 | 401 |  |
| PASS | CUSTOMER calls ADMIN endpoint -> 403 (RBAC) | GET | `/api/v1/orders/admin` | 403 | 403 |  |
| PASS | Internal route blocked at gateway -> 403 | GET | `/api/v1/orders/internal/00000000-0000-0000-0000-000000000000/vendor-breakdown` | 403 | 403 |  |
| PASS | Internal download-url blocked at gateway -> 403 | GET | `/api/v1/products/00000000-0000-0000-0000-000000000000/download-url` | 403 | 403 |  |
| PASS | Direct call to order-service :8087 (bypass gateway) -> 403 | GET | `http://localhost:8087/api/v1/orders/my` | 403 | 403 |  |
| PASS | Direct call with spoofed Referer: swagger -> 403 | GET | `http://localhost:8081/api/v1/users/internal/vendors/00000000-0000-0000-0000-000000000000/status` | 403 | 403 |  |
| PASS | CORS preflight from allowed origin -> 200 | OPTIONS | `/api/v1/cart` | 200 | 200 |  |
| PASS | CORS preflight from foreign origin -> 403 | OPTIONS | `/api/v1/cart` | 403 | 403 |  |

## 4. Vendor onboarding & admin approval

| Result | Check | Method | Path | Expected | Actual | Note |
|---|---|---|---|---|---|---|
| PASS | Register VENDOR (status PENDING) | POST | `/api/v1/auth/register` | 200 | 200 |  |
| PASS | Unapproved vendor cannot create product -> 403 | POST | `/api/v1/products/vendor` | 400/403 | 403 |  |
| PASS | Login ADMIN (seeded) | POST | `/api/v1/auth/login` | 200 | 200 |  |
| PASS | ADMIN lists pending vendors | GET | `/api/v1/admin/vendors/pending` | 200 | 200 |  |
| PASS | ADMIN approves vendor (path id = vendor PROFILE id) | POST | `/api/v1/admin/vendors/edd9d14a-8615-40bd-882f-0d4ec9163e02/approve` | 200 | 200 |  |

## 5. Product & category CRUD (product-service)

| Result | Check | Method | Path | Expected | Actual | Note |
|---|---|---|---|---|---|---|
| PASS | ADMIN creates category | POST | `/api/v1/categories` | 200/201 | 201 |  |
| PASS | VENDOR creates DIGITAL product (?publish=true) -> 201 | POST | `/api/v1/products/vendor` | 201 | 201 |  |
| PASS | Product validation: missing price -> 400 | POST | `/api/v1/products/vendor` | 400 | 400 |  |
| PASS | VENDOR updates product (PUT) | PUT | `/api/v1/products/vendor/cbcf1ba1-685f-4471-a80b-46f92a059ad0` | 200 | 200 |  |
| PASS | ADMIN uploads digital asset (multipart) | POST | `/api/v1/products/cbcf1ba1-685f-4471-a80b-46f92a059ad0/assets` | 200 | 200 |  |
| PASS | Product visible in public catalog | GET | `/api/v1/products/cbcf1ba1-685f-4471-a80b-46f92a059ad0` | 200 | 200 |  |
| PASS | VENDOR lists own products | GET | `/api/v1/products/vendor/my-products` | 200 | 200 |  |

## 6. Cart (cart-service)

| Result | Check | Method | Path | Expected | Actual | Note |
|---|---|---|---|---|---|---|
| PASS | Add product to cart | POST | `/api/v1/cart/items` | 200 | 200 |  |
| PASS | Digital qty > 1 rejected -> 400 | PUT | `/api/v1/cart/items/cbcf1ba1-685f-4471-a80b-46f92a059ad0` | 400 | 400 |  |
| PASS | Get cart | GET | `/api/v1/cart` | 200 | 200 |  |
| PASS | Remove item (DELETE) | DELETE | `/api/v1/cart/items/cbcf1ba1-685f-4471-a80b-46f92a059ad0` | 200 | 200 |  |
| PASS | Re-add item for checkout | POST | `/api/v1/cart/items` | 200 | 200 |  |

## 7. Order (order-service)

| Result | Check | Method | Path | Expected | Actual | Note |
|---|---|---|---|---|---|---|
| PASS | Create order (server-side pricing) | POST | `/api/v1/orders` | 200 | 200 |  |
| PASS | Order validation: empty items -> 400 | POST | `/api/v1/orders` | 400 | 400 |  |
| PASS | Get order by id (owner) | GET | `/api/v1/orders/ade29a68-460a-4163-8091-17656704e0d2` | 200 | 200 |  |
| PASS | Malformed UUID path -> 400 | GET | `/api/v1/orders/not-a-uuid` | 400 | 400 |  |
| PASS | Another user reads this order -> denied | GET | `/api/v1/orders/ade29a68-460a-4163-8091-17656704e0d2` | 403/404 | 403 |  |

## 8. Payment (payment-service, Razorpay sandbox)

| Result | Check | Method | Path | Expected | Actual | Note |
|---|---|---|---|---|---|---|
| PASS | Create payment without amount -> 400 | POST | `/api/v1/payments/create-order` | 400 | 400 |  |
| PASS | Create Razorpay order for order total | POST | `/api/v1/payments/create-order` | 200 | 200 |  |
| PASS | Verify payment (sandbox signature) | POST | `/api/v1/payments/verify` | 200 | 200 |  |
| PASS | Verify again is idempotent | POST | `/api/v1/payments/verify` | 200 | 200 |  |
| PASS | Order transitioned to PAID (payment -> order sync) | GET | `/api/v1/orders/ade29a68-460a-4163-8091-17656704e0d2` | PAID | PAID |  |
| PASS | Customer payment history | GET | `/api/v1/payments/my-transactions` | 200 | 200 |  |

## 9. Fulfillment, entitlement & secure download

| Result | Check | Method | Path | Expected | Actual | Note |
|---|---|---|---|---|---|---|
| PASS | Entitlement granted via outbox event | GET | `/api/v1/entitlements` | ACTIVE | ACTIVE |  |
| PASS | Get signed download URL (entitlement-checked) | GET | `/api/v1/downloads/cbcf1ba1-685f-4471-a80b-46f92a059ad0` | 200 | 200 |  |
| PASS | Download file with valid HMAC signature | GET | `/api/v1/products/assets/download` | 200 | 200 |  |
| PASS | Tampered signature rejected | GET | `/api/v1/products/assets/download` | 400/401/403 | 403 |  |
| PASS | Non-buyer cannot get download URL | GET | `/api/v1/downloads/cbcf1ba1-685f-4471-a80b-46f92a059ad0` | 403/404 | 403 |  |

## 10. Vendor earnings (90/10 ledger)

| Result | Check | Method | Path | Expected | Actual | Note |
|---|---|---|---|---|---|---|
| PASS | VENDOR earnings show 90% credit | GET | `/api/v1/payments/vendor/earnings` | 200 | 200 |  |
| PASS | VENDOR sales report | GET | `/api/v1/orders/vendor/my-sales` | 200 | 200 |  |
| PASS | VENDOR cannot read another vendor's earnings -> 403 | GET | `/api/v1/payments/vendor/earnings` | 403 | 403 |  |

## 11. Admin oversight & refund

| Result | Check | Method | Path | Expected | Actual | Note |
|---|---|---|---|---|---|---|
| PASS | ADMIN lists all orders | GET | `/api/v1/orders/admin` | 200 | 200 |  |
| PASS | ADMIN lists all payments | GET | `/api/v1/payments/admin/all` | 200 | 200 |  |
| PASS | CUSTOMER cannot refund -> 403 | POST | `/api/v1/payments/refund` | 403 | 403 |  |
| PASS | ADMIN full refund | POST | `/api/v1/payments/refund` | 200 | 200 |  |
| PASS | Entitlement revoked after refund (download denied) | GET | `/api/v1/downloads/cbcf1ba1-685f-4471-a80b-46f92a059ad0` | 403/404 | denied |  |
| PASS | Order no longer PAID after refund | GET | `/api/v1/orders/ade29a68-460a-4163-8091-17656704e0d2` | 200 | 200 |  |

## 12. Error handling & logout

| Result | Check | Method | Path | Expected | Actual | Note |
|---|---|---|---|---|---|---|
| PASS | Malformed JSON body -> 400 | POST | `/api/v1/orders` | 400 | 400 |  |
| PASS | Unsupported HTTP method -> 405 | DELETE | `/api/v1/orders/ade29a68-460a-4163-8091-17656704e0d2` | 405 | 405 |  |
| PASS | Unknown product id -> 404 | GET | `/api/v1/products/11111111-2222-3333-4444-555555555555` | 404 | 404 |  |
| PASS | Logout | POST | `/api/v1/auth/logout` | 200 | 200 |  |
