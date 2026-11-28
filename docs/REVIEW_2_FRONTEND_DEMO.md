# ByteVault Media — Review 2 Frontend Demo (step by step)

> Walked through live in the browser on 29 Nov 2026 against the running stack:
> - **Accounts:** vendor registration → admin approval → vendor publishes a product → customer buys it → admin refunds it (partial, then full) → customer's license revoked.
> - **Proof:** every step was checked in the databases afterwards.
> - **Length:** about **15–20 minutes**.
> - **Rubrics:** each step names the rubric it supports.
>
> During the walkthrough I fixed **3 frontend bugs** that would have broken this demo (section 5). Those fixes are not committed yet.

---

## 0. Before the reviewer arrives

| # | Do | Check |
|---|---|---|
| 1 | Start the backend: `powershell -ExecutionPolicy Bypass -File tools\run-services-maven.ps1 -ProductReplica` | every line `[UP]`, then wait 30 s |
| 2 | Start the frontend: `npm --prefix frontend\customer-portal run dev` | http://localhost:5173 opens |
| 3 | Open tabs: **app** (http://localhost:5173), **Eureka** (http://localhost:8761), **Swagger** (http://localhost:8080/swagger-ui.html), a **terminal** in the repo root | — |
| 4 | Make sure no one is logged in: open the app → avatar (top right) → **Sign Out** | the header shows **Sign In / Create Account** |
| 5 | Pick a **new email for the vendor** you'll register live, e.g. `demo.vendor.<today>@example.com` (each email can register only once) | — |
| 6 | Use a **maximised browser window**. On narrow windows the admin tables hide their action buttons off to the right | — |

**Seeded accounts:** admin `admin@bytevault.com`, customer `customer@bytevault.com`. The passwords are in `.env` / `README.md`.

**Clutter warning:** the automated test runs left many products ("Env Test Product…"), categories ("E2E Category mx…") and pending vendors ("verifier_vend_…") in the databases. They're harmless, but they look messy. Either reset the databases and re-seed before the review, or say *"these are records created by our automated test suites"*.

---

## 1. Opening: the storefront (1 min) — Rubrics 1, 3
1. Open **http://localhost:5173**. Say: *"React 19 + Vite single-page app. Every request goes to the Spring Cloud Gateway on :8080."*
2. Click **Discover → Catalog**. Products and categories load from **product-service**, without logging in (public catalog).
3. **Optional proof:** press F12 → Network. The calls go to `localhost:8080/api/v1/products`. Point out the response envelope `{success, message, data, status}`.

Say: *"The gateway routes `/api/v1/products` to product-service through Eureka. Two product instances are running, and the gateway load-balances between them."*

---

## 2. Vendor registration (2 min) — Rubric 2
1. Click **Create Account** → choose the **Vendor** card.
2. Fill in:
   - **Full name**, e.g. `Demo Vendor`
   - **Email**, e.g. `demo.vendor.<today>@example.com`
   - **Password + confirm:** `Vendor@123`
   - **Store name:** `Demo Blueprints Studio`
   - **Store description:** `Spring Boot microservice handbooks`
3. Submit. You're logged in and taken to the home page.
4. Go to **http://localhost:5173/vendor**.
   **Show:** the **AWAITING APPROVAL** chip and the card *"Vendor Application Under Review"*.

Say: *"Registration returned a 15-minute JWT plus a refresh token. A new vendor is PENDING, and product-service refuses product writes with 403 until an admin approves. You can see the 403 in the network tab on `/products/vendor/my-products`."*

---

## 3. Admin approves the vendor (2 min) — Rubric 2 (role-based access)
1. Avatar → **Sign Out** → **Sign In** as **admin**.
2. Go to **http://localhost:5173/admin** → the **Pending Approvals** tab is open by default.
3. Find **Demo Blueprints Studio** (scroll down; newest is last) → **Approve** → **Confirm Approval**.
   **Show:** the toast *"Vendor application APPROVED. Seller privileges activated."*
4. Briefly show the other admin tabs: Vendor Directory, Marketplace Catalog, Platform Metrics, User Accounts, **Payments & Refunds**.

Say: *"Only ADMIN can do this. It's checked at the gateway and by `@PreAuthorize` in identity-service. A customer calling the same API gets 403."*

---

## 4. Vendor publishes a product (2 min) — Rubrics 1, 3
1. **Sign Out** → **Sign In** as the vendor.
2. Go to **/vendor**. **Show:** the chip now says **APPROVED SELLER**.
3. Click **+ Add New Product** and fill in:
   - **DIGITAL ASSET**
   - **Name:** `Spring Microservices Handbook (Demo)`
   - **Price:** `199`
   - **Category:** E-Books
   - **Description:** anything
4. Click **Publish Directly**.
   **Show:** the toast *"Product published directly to marketplace catalog!"*, and the row shows **DIGITAL · ₹199.00 · PUBLISHED**.

Say: *"product-service checked with identity-service over Feign that this vendor is APPROVED. The result is cached for 60 seconds so we don't call identity on every request."*

---

## 5. Customer buys it (4 min) — Rubrics 1, 3, 4 (the core purchase flow)
1. **Sign Out** → **Sign In** as **customer**.
2. Type `Spring Microservices Handbook (Demo)` in the header search → **Enter** → open the product.
3. Click **Unlock in Digital Vault** (adds it to the cart; the toast says "added to cart").
4. Click the **cart icon**.
   **Show:** 1 item, **₹199.00**. The cart is stored in **cart_db** (PostgreSQL), not the browser.
5. Click **Checkout (1 Item)**.
   - **Step 1:** **Razorpay Sandbox Simulation** is selected → click **Review Order**.
   - **Step 2:** **Final Order Confirmation** → click **Place Order & Pay · ₹199.00**.
6. The **Razorpay Sandbox Simulator** dialog opens. **Show its execution log**:
   - "Order persisted in PostgreSQL… (Status: PENDING)"
   - "Server-priced order total: ₹199.00"
   - "Payment order session initialized"
7. Click **Simulate Payment Success**.
   **Show:** the **ORDER CONFIRMED & PAID** page, the license key, and **Download Asset Package**.

Say, pointing at the architecture slide:
> "The customer paid. payment-service checked the Razorpay HMAC signature and called order-service over Feign. order-service marked the order PAID **and** wrote an outbox event in the same database transaction. Fulfillment-service then issued the license, the vendor ledger was credited 90%, and notification-service got the confirmation email request. One trace ID follows all of it through the logs."

**Prove it in the databases** (terminal; asks for the DB password):
```powershell
& "C:\Program Files\PostgreSQL\13\bin\psql.exe" -U postgres -h localhost -d order_db -c "select order_number,status,total_amount from orders order by created_at desc limit 1"
& "C:\Program Files\PostgreSQL\13\bin\psql.exe" -U postgres -h localhost -d payment_db -c "select gross_amount,platform_fee,net_amount,status from vendor_ledger order by created_at desc limit 1"
& "C:\Program Files\PostgreSQL\13\bin\psql.exe" -U postgres -h localhost -d fulfillment_db -c "select status from entitlements order by created_at desc limit 1"
```
Expected:

| Database | Result |
|---|---|
| order_db | `PAID 199.00` |
| payment_db (ledger) | `199.00 / 19.90 / 179.10` |
| fulfillment_db | `ACTIVE` |

8. **Download:** click **Download Asset Package (.ZIP)**. The browser downloads through an **HMAC-signed link that expires in 15 minutes**.
   ⚠️ A product created in the UI has no uploaded file. product-service serves a small placeholder, so **don't open the file**. To open a real PDF/ZIP, buy a product created by `tools\seed-demo.ps1` instead.

**Vendor earnings (90/10):** the vendor dashboard has **no earnings page**. Show it in Swagger: log in as the vendor → **Authorize** → **5. Payment Service** → `GET /api/v1/payments/vendor/earnings` → net = 90% of the sale.

---

## 6. New feature: refunds (4 min) — Rubrics 3, 4
1. **Sign Out** → **Sign In** as **admin** → **/admin** → **Payments & Refunds**.
   **Show:** the new order at the top: **₹199.00 · SUCCESS**, with a **Refund** button.
2. Click **Refund** to open the **Issue Refund** dialog. It explains that a full refund cancels the order and revokes the download.
3. **Validation in the browser:** amount `250`, reason `Customer reported the file does not open` → **Confirm Refund**.
   **Show:** *"Refund cannot exceed the payment of ₹199.00."*
4. **Partial refund:** amount `50` → **Confirm Refund**.
   **Show:** the toast *"Refund … of ₹50.00 issued"*; the status becomes **PARTIALLY REFUNDED**.
   Say: *"The order stays PAID and the customer keeps access. The vendor's share is reduced in proportion."*
5. **Validation on the server:** open **Refund** again. The dialog warns *"Part of this payment was already refunded."* Enter `150` → **Confirm Refund**.
   **Show:** *"Cumulative refund amount (200.00) cannot exceed original transaction amount (199.00)."* That message comes from **payment-service**, not the browser.
6. **Full refund:** amount `149` → **Confirm Refund**.
   **Show:** the status becomes **REFUNDED**.
   Say: *"This one completes the payment, so payment-service called order-service (order CANCELLED), which called fulfillment-service (license REVOKED), and the vendor's ledger entry was reversed. Each dialog opening also carries an idempotency key, so a double click can never refund twice."*
7. **Sign Out** → **Sign In** as **customer** → avatar → **Digital Vault** (`/account?tab=downloads`).
   **Show:** *"0 active · 1 revoked or expired"*, **Refunded · License revoked**, **ACCESS REVOKED**, and no download button.

**Prove it** (optional):

```powershell
& "C:\Program Files\PostgreSQL\13\bin\psql.exe" -U postgres -h localhost -d payment_db -c "select amount, created_at from refunds order by created_at desc limit 2"
```

Expected rows: **149.00** and **50.00**. The order is CANCELLED and the entitlement REVOKED.

---

## 7. Close: resilience and tests (2–3 min) — Rubrics 3, 4
- **Eureka** (http://localhost:8761): 8 services, PRODUCT-SERVICE × 2.
- **Health:** http://localhost:8087/actuator/health shows status UP, with `circuitBreakers` UP.
- **Tests:** *"343 automated tests, 0 failures, plus 184 live checks through the gateway"*. Show `docs/ByteVault_Swagger_Test_Report.pdf`.
- **Optional failover:** stop the 8085 product instance and keep browsing the catalog; nothing fails. The gateway health-checks instances every 2 s.

---

## 8. If something goes wrong

| Symptom | Fix |
|---|---|
| Page shows a 503 or empty lists right after startup | The gateway's Eureka view is still refreshing. Wait 30 s and reload |
| Logged out unexpectedly after ~15 min | The access token expired. The app refreshes automatically on a 401; if not, sign in again |
| `/login` redirects to the home page | You're still signed in. Use avatar → **Sign Out** first |
| Admin table has no **Approve / Refund** buttons | The window is too narrow. Maximise it or scroll the table right |
| "Already in your cart" toast | Digital items are limited to quantity 1 (by design) |
| Buying a **GEAR / physical** product fails | Expected: physical goods are disabled in this release (digital-only). Only demo DIGITAL products |

---

## 9. Frontend fixes made during this walkthrough (not committed yet)

| # | Bug | Effect in the demo | Fix |
|---|---|---|---|
| 1 | New vendors come back as `PENDING`, but the vendor page only knew `PENDING_APPROVAL` | A new vendor saw a **blank workspace** | `VendorDashboard.jsx` treats both values as pending |
| 2 | The cart sent `{id, title, price}`, but cart-service expects `{productId, productName, unitPrice}` (and returns those names too) | "Add to cart" silently saved an **empty cart**, so nothing could be bought | `CartContext.jsx` maps between the two shapes; the server stays authoritative for price and name |
| 3 | Checkout added a client-side **8% tax** and charged ₹214.92, while order-service priced the order at ₹199 | order-service rejected the amount, the order **stayed PENDING**, and the customer got nothing | Tax removed (prices are tax-inclusive); checkout charges the **server's** order total |

**Known gaps (not fixed):**
- No vendor earnings or sales page in the UI.
- No file upload for vendors.
- Ratings ("36 reviews") are placeholder text.
- Physical "GEAR" items are listed even though they can't be bought.
