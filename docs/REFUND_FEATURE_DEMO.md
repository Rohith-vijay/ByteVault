# New feature: Refunds (full and partial)

**One-line pitch:** an admin can refund a customer's payment, fully or partially. The refund flows through 4 microservices automatically:
- payment-service records the refund and reverses the vendor's 90% share;
- order-service cancels the order;
- fulfillment-service revokes the customer's download;
- the customer sees all of it in their account.

---

## 1. How it works (what to explain)

```
Admin (frontend or Swagger)
   │  POST /api/v1/payments/refund   {orderId, amount, reason, idempotencyKey}
   ▼
API Gateway :8080 ── checks JWT, role must be ADMIN, adds X-Gateway-Secret
   ▼
payment-service :8091
   1. Validate: amount > 0, order has a CAPTURED payment (else 404),
      total refunded so far + this refund <= amount paid (else 400)
   2. Idempotency: same idempotencyKey again → returns the same refund, never refunds twice
   3. Save Refund row; payment → PARTIALLY_REFUNDED or REFUNDED
   4. Vendor ledger: reverse the vendor's 90% share (proportionally for a partial refund)
   5. Full refund only → Feign call ───────────────┐
                                                   ▼
                              order-service :8087  POST /internal/{id}/refund-cancel
                                 order PAID → CANCELLED
                                 Feign call ───────┐
                                                   ▼
                              fulfillment-service :8088  POST /internal/revoke-by-order
                                 entitlement ACTIVE → REVOKED  → download now returns 403
```

**Partial vs full**

| | Partial refund (e.g. ₹50 of ₹199) | Full refund (the remaining amount) |
|---|---|---|
| Payment status | `PARTIALLY_REFUNDED` | `REFUNDED` |
| Order | stays `PAID` | becomes `CANCELLED` |
| Customer download | still works | revoked → 403 |
| Vendor ledger | net recalculated on what's left: 90% × (199 − 50) = **134.10** | entry `REFUNDED`, vendor share fully reversed |

**If order-service is down during a full refund:** the refund is still saved, and the payment is marked `REFUND_PENDING`. The scheduled reconciler in `PaymentOrderSyncService` retries the cancel until it succeeds. Nothing is lost.

**Code to open if asked:**
- `payment-service/.../service/RefundService.java`: the rules
- `payment-service/.../controller/PaymentController.java`: `@PostMapping("/refund")` with `@PreAuthorize("hasRole('ADMIN')")`
- `payment-service/.../service/VendorLedgerService.java`: `reverseTransactionForRefund`
- `order-service/.../service/OrderService.java`: `refundCancel` (cancel + revoke)
- Frontend: `customer-portal/src/pages/AdminDashboard.jsx` (**Payments & Refunds** tab) and `Account.jsx` (vault shows "Refunded · License revoked")

**Tests:**
- `RefundServiceTest`, `RefundEdgeCaseTest`, `PaymentTransactionRepositoryJpaTest` (JUnit 5 + AssertJ)
- Live suite: `node tools\refund-feature-tests.js` → **43/43** ([results](evidence/REFUND_FEATURE_RESULTS.md))

---

## 2. Frontend demo (you do this)

Open **http://localhost:5173**. Use two browser windows, or log out and log in between steps.

### Step 1: a customer buys something
1. Top right → **Sign In**. Log in as a customer, or use **Create Account** to make a new customer.
2. Open any **digital** product → **Add to Cart** → cart icon → **Checkout** → pay. The sandbox payment succeeds automatically.
3. Top right profile icon → **Account**:
   - **Orders**: the new order shows **PAID**.
   - **My Digital Vault**: the product shows **Commercial License Active** and a **Download Asset** button.

> **Ready-made backup:** if checkout misbehaves during the review, there is already a paid order you can refund:
> - customer `refund.customer.mx0mdutv@example.com`, test password `Customer@123`
> - order `e0595ecd…`, ₹199, status SUCCESS

### Step 2: the admin issues a partial refund
1. Log out, then go to **Sign In** → click the **⚡ Admin** button in "1-click demo accounts" → **Sign In to Platform**.
2. Go to **http://localhost:5173/admin**.
3. In the left menu, click **Payments & Refunds**. You see every payment: order, Razorpay payment id, amount, status and date.
4. On the customer's order (status **SUCCESS**), click the red **Refund** button at the far right.
5. The **Issue Refund** box opens with the full amount filled in.
   - **First show a rejection:** type `250` (more than paid) and the reason `testing` → **Confirm Refund**. A red message appears: *Refund cannot exceed the payment of ₹199.00.*
   - **Now the partial refund:** change the amount to `50`, keep a reason, e.g. `Customer reported a broken chapter` → **Confirm Refund**.
6. A green toast appears: *Refund xxxxxxxx of ₹50.00 issued…* The row's status becomes **PARTIALLY REFUNDED**.

### Step 3: the admin refunds the rest
1. Click **Refund** on the same row again. A yellow note appears: *Part of this payment was already refunded*, and the amount box is empty.
2. Type `150` → **Confirm Refund**. The backend rejects it with a red message: *Cumulative refund amount (200.00) cannot exceed original transaction amount (199.00).*
3. Type `149` → **Confirm Refund**. A green toast appears, the status becomes **REFUNDED**, and the action column says **Fully refunded**.

### Step 4: what the customer sees
Log back in as the customer → **Account**:
- **Orders**: the order is now **CANCELLED**.
- **My Digital Vault**: the item shows **Refunded · License revoked** and an **ACCESS REVOKED** badge. The Download button is gone, and the header says "… 1 revoked or expired".

---

## 3. Swagger demo (backend proof)

Open **http://localhost:8080/swagger-ui.html**.

**A. Log in as admin**
1. Top right **Select a definition** → **1. Identity Service** → `POST /api/v1/auth/login` → **Try it out** → body:
   ```json
   { "email": "admin@bytevault.com", "password": "<ADMIN_PASSWORD from .env>" }
   ```
2. **Execute**, then copy `data.token` from the response.
3. Click **Authorize** 🔓 (top right) → paste the token → **Authorize** → **Close**.

**B. Find a paid order**
- Select **5. Payment Service** → `GET /api/v1/payments/admin/all` → **Try it out** → **Execute**.
- Pick an entry with `"status": "SUCCESS"` and copy its `orderId`.

**C. Partial refund**: `POST /api/v1/payments/refund`
```json
{
  "orderId": "PASTE-ORDER-ID",
  "amount": 50,
  "reason": "Customer reported a broken chapter",
  "idempotencyKey": "demo-refund-1"
}
```
→ **200** with `refundId`, `"amount": 50`, `"status": "SUCCESS"`.

**D. Idempotency**
- Execute **exactly the same body again** → **200** with the **same `refundId`**. Nothing was refunded twice.
- What to say: *"A retry or double click can never refund twice."*

**E. Rejections** (each one is a rule)

| Body change | Result |
|---|---|
| `"amount": 500` | **400** "Cumulative refund amount … cannot exceed original transaction amount" |
| `"amount": 0` | **400** Validation failed |
| `"orderId": "00000000-0000-0000-0000-000000000000"` | **404** "No captured payment found for order … nothing to refund" |
| remove `orderId` | **400** Validation failed |

**F. Full refund of the rest**
- Same endpoint, with `"amount": 149` (if paid 199) and a new key `"idempotencyKey": "demo-refund-2"` → **200**.
- Run `GET /api/v1/payments/admin/all` again → this order's status is now **REFUNDED**.
- Refund again with `"amount": 1` → **400** "Transaction has already been fully refunded."

**G. Security**
1. Log in as a **customer** (Identity Service → login).
2. **Authorize** with that token.
3. Call `POST /api/v1/payments/refund` → **403**. Only ADMIN can refund.
4. With no token at all → **401**.

---

## 4. Likely questions about refunds

**Q: Why only admin?** A customer refunding themselves would be fraud. Refunds are a back-office decision. It's enforced twice: by `@PreAuthorize("hasRole('ADMIN')")`, and by an explicit role check in the controller.

**Q: What stops refunding more than was paid?** Before each refund, the service adds up all earlier successful refunds for the order. If that total plus the new refund would exceed the captured amount, it returns 400.

**Q: What if the admin double-clicks or the network retries?** The `idempotencyKey` is unique. A repeat with the same key returns the stored refund and does nothing again. The frontend generates one key each time the dialog is opened.

**Q: Why does a partial refund not cancel the order?** The customer keeps the product (for example, a discount for a small defect). Only a refund of the full amount cancels the order and revokes access.

**Q: What happens to the vendor's money?** The ledger is reversed. A full refund marks the vendor's entry `REFUNDED` and takes back the whole share. A partial refund reduces the base, and the 90/10 split is recalculated on what's left.

**Q: What if order-service is down when refunding?** The money side is committed first and the payment is marked `REFUND_PENDING`. A scheduled reconciler keeps retrying the order cancel and download revoke. This is eventual consistency without losing anything.

**Q: Why can't the customer simply cancel a paid order?** That was a bug we fixed. A paid order used to be cancellable, so the customer could keep the product without paying. Now cancelling a PAID order returns 400 "request a refund instead", and the refund flow is the only way back.

**Q: Is it a real Razorpay refund?** This build uses the Razorpay **sandbox simulator**, so no real money moves. In production, `RefundService` would call Razorpay's refund API at the point where it saves the refund.

---

## 5. The whole system workflow in one page (know this cold)

1. **Startup order:** discovery-server (Eureka, 8761) → the 7 services register → api-gateway (8080) → frontend (5173).
   - Check http://localhost:8761: every service is **UP**.
2. **Register / login** (identity-service 8081):
   - BCrypt password hashing.
   - Login returns a **JWT** (15 minutes) and a **refresh token** (7 days, rotated on each use).
3. **Every request** goes to the gateway:
   - JWT is checked; missing or invalid → 401.
   - Client-sent `X-User-*` headers are stripped and replaced with verified ones, plus a gateway secret.
   - The request is routed via Eureka (`lb://service-name`).
   - Services reject any call without the secret (403). Calling a service directly doesn't work.
4. **Vendor** registers → status PENDING → **admin approves** → vendor can publish products (product-service 8084).
5. **Customer** adds to cart (cart-service 8086) → **places an order** (order-service 8087).
   - The **server** fetches the real price from product-service; the client can't set prices.
   - A **circuit breaker** returns 503 if product-service is down.
6. **Payment** (payment-service 8091):
   - create-order → verify the signature → Feign `mark-paid` to order-service.
   - The **amount must match the order total**, which blocks the underpayment attack.
7. **Order PAID** → the **outbox** event is saved in the same DB transaction → a scheduler delivers it to **fulfillment** (8088) → **entitlement ACTIVE**.
8. **Download:** the customer gets an **HMAC-signed, expiring URL**. A tampered URL returns 403.
9. **Vendor earnings:** a 90/10 ledger (vendor 90%, platform 10%).
10. **Refund (new):** admin → payment → order CANCELLED → fulfillment REVOKED. See section 1.
11. **Notifications** (8090): order and payment emails and events.
12. **Errors** always use one JSON shape `{success, message, data, status, timestamp}` with the real HTTP code. Every request carries an `X-Correlation-ID` so it can be traced in the logs.

**Numbers to remember:**
- 337 JUnit tests passing.
- Live suites: E2E 76/76, edge cases 65/65, refunds 43/43.
- 7 business services plus Eureka and the gateway; one database per service.
