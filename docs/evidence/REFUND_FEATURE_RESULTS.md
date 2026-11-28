# Refund feature: live verification results

_Run `mx0rs1sn` on 2026-11-28T18:54:49.200Z through the API Gateway (http://localhost:8080). Command: `node tools\refund-feature-tests.js`_

**43/43 checks passed.**

| # | Check | Method | Endpoint | Expected | Actual | Result | Note |
|---|---|---|---|---|---|---|---|
| 1 | Register CUSTOMER | POST | `/api/v1/auth/register` | 200 | 200 | PASS |  |
| 2 | Register VENDOR | POST | `/api/v1/auth/register` | 200 | 200 | PASS |  |
| 3 | Login ADMIN | POST | `/api/v1/auth/login` | 200 | 200 | PASS |  |
| 4 | ADMIN approves vendor | POST | `/api/v1/admin/vendors/62e18282-3fed-46d7-b6a3-4fd7a75566fc/approve` | 200 | 200 | PASS |  |
| 5 | VENDOR publishes a DIGITAL product (Rs 199) | POST | `/api/v1/products/vendor?publish=true` | 201 | 201 | PASS |  |
| 6 | Order A: create order | POST | `/api/v1/orders` | 200 | 200 | PASS |  |
| 7 | Order A: create Razorpay order | POST | `/api/v1/payments/create-order` | 200 | 200 | PASS |  |
| 8 | Order A: verify payment | POST | `/api/v1/payments/verify` | 200 | 200 | PASS |  |
| 9 | Order A: order is PAID | GET | `/api/v1/orders/7f0d6bce-88d4-4e7e-8e35-d465fc061415` | PAID | PAID | PASS |  |
| 10 | Order A: customer can download (entitlement ACTIVE) | GET | `/api/v1/downloads/cc6570f5-71a7-4798-9025-e81d1952a52f` | 200 | 200 | PASS |  |
| 11 | Order A: vendor ledger credited 90% (gross 199, net 179.10) | GET | `/api/v1/payments/vendor/earnings` | 179.10 | 179.10 | PASS |  |
| 12 | No token -> 401 | POST | `/api/v1/payments/refund` | 401 | 401 | PASS | Access Unauthorized: Missing or invalid token. |
| 13 | CUSTOMER cannot refund (even own order) -> 403 | POST | `/api/v1/payments/refund` | 403 | 403 | PASS | Access denied: Access Denied |
| 14 | VENDOR cannot refund -> 403 | POST | `/api/v1/payments/refund` | 403 | 403 | PASS | Access denied: Access Denied |
| 15 | CUSTOMER cannot list all payments -> 403 | GET | `/api/v1/payments/admin/all` | 403 | 403 | PASS | Access denied: Access denied: Admin role required. |
| 16 | Direct call to payment-service :8091 (bypass gateway) -> 403 | POST | `http://localhost:8091/api/v1/payments/refund` | 403 | 403 | PASS | Access Forbidden: Direct calls not allowed. |
| 17 | Missing orderId -> 400 | POST | `/api/v1/payments/refund` | 400 | 400 | PASS | Validation failed |
| 18 | Missing amount -> 400 | POST | `/api/v1/payments/refund` | 400 | 400 | PASS | Validation failed |
| 19 | Amount 0 -> 400 | POST | `/api/v1/payments/refund` | 400 | 400 | PASS | Validation failed |
| 20 | Negative amount -> 400 | POST | `/api/v1/payments/refund` | 400 | 400 | PASS | Validation failed |
| 21 | Malformed orderId -> 400 | POST | `/api/v1/payments/refund` | 400 | 400 | PASS | Malformed or missing request body |
| 22 | Unknown order (never paid) -> 404 | POST | `/api/v1/payments/refund` | 404 | 404 | PASS | No captured payment found for order 00000000-0000-0000-0000-000000000000; nothing to refund. |
| 23 | Real but UNPAID order -> 404 (no phantom refund) | POST | `/api/v1/payments/refund` | 404 | 404 | PASS | No captured payment found for order 517b92d8-96ea-411a-9959-61fae8e315ad; nothing to refund. |
| 24 | Refund more than paid (200 > 199) -> 400 | POST | `/api/v1/payments/refund` | 400 | 400 | PASS | Cumulative refund amount (200) cannot exceed original transaction amount (199.00). |
| 25 | ADMIN partial refund Rs 50 -> 200 | POST | `/api/v1/payments/refund` | 200 | 200 | PASS |  |
| 26 | Idempotent replay (same key) -> same refund, not applied twice | POST | `/api/v1/payments/refund` | 200 | 200 | PASS |  |
| 27 | Payment status PARTIALLY_REFUNDED | GET | `/api/v1/payments/admin/all` | PARTIALLY_REFUNDED | PARTIALLY_REFUNDED | PASS |  |
| 28 | Order stays PAID after a partial refund | GET | `/api/v1/orders/7f0d6bce-88d4-4e7e-8e35-d465fc061415` | PAID | PAID | PASS |  |
| 29 | Customer can still download after a partial refund | GET | `/api/v1/downloads/cc6570f5-71a7-4798-9025-e81d1952a52f` | 200 | 200 | PASS |  |
| 30 | Vendor ledger PARTIALLY_REFUNDED: refunded 50, vendor net now 134.10 (90% of 149) | GET | `/api/v1/payments/vendor/earnings` | 50.00 / 134.10 | 50.00 / 134.10 | PASS |  |
| 31 | Remaining is 149: refund 150 -> 400 (cumulative > paid) | POST | `/api/v1/payments/refund` | 400 | 400 | PASS | Cumulative refund amount (200.00) cannot exceed original transaction amount (199.00). |
| 32 | ADMIN refunds remaining Rs 149 -> 200 | POST | `/api/v1/payments/refund` | 200 | 200 | PASS |  |
| 33 | Payment status REFUNDED | GET | `/api/v1/payments/admin/all` | REFUNDED | REFUNDED | PASS |  |
| 34 | Order moved to CANCELLED (payment -> order Feign call) | GET | `/api/v1/orders/7f0d6bce-88d4-4e7e-8e35-d465fc061415` | CANCELLED | CANCELLED | PASS |  |
| 35 | Download access revoked (order -> fulfillment) | GET | `/api/v1/downloads/cc6570f5-71a7-4798-9025-e81d1952a52f` | 403 | denied | PASS |  |
| 36 | Vendor ledger entry REFUNDED (vendor share reversed) | GET | `/api/v1/payments/vendor/earnings` | REFUNDED | REFUNDED | PASS |  |
| 37 | Refund again after full refund -> 400 (already refunded) | POST | `/api/v1/payments/refund` | 400 | 400 | PASS | Transaction has already been fully refunded. |
| 38 | Customer still sees the order (history kept) | GET | `/api/v1/orders/7f0d6bce-88d4-4e7e-8e35-d465fc061415` | 200 | 200 | PASS |  |
| 39 | Order B (frontend demo): create order | POST | `/api/v1/orders` | 200 | 200 | PASS |  |
| 40 | Order B (frontend demo): create Razorpay order | POST | `/api/v1/payments/create-order` | 200 | 200 | PASS |  |
| 41 | Order B (frontend demo): verify payment | POST | `/api/v1/payments/verify` | 200 | 200 | PASS |  |
| 42 | Order B (frontend demo): order is PAID | GET | `/api/v1/orders/29af938e-03d8-4adf-b010-056eb2f0035d` | PAID | PAID | PASS |  |
| 43 | Customer cannot cancel a PAID order (must be refunded) -> 400 | POST | `/api/v1/orders/29af938e-03d8-4adf-b010-056eb2f0035d/cancel` | 400 | 400 | PASS | Order 29af938e-03d8-4adf-b010-056eb2f0035d is already paid (PAID). Paid orders cannot be cancelled directly; r |

Paid order left for the frontend demo: `29af938e-03d8-4adf-b010-056eb2f0035d` (customer `refund.customer.mx0rs1sn@example.com`, test password `Customer@123`).
