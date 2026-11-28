# ByteVault — Swagger Demo, click by click

Follow the steps in order. Each step tells you **where to click** and **what to type**.

**Tip:** to find an endpoint on a long page, press **Ctrl + F** and type part of its name, e.g. `auth/login`.

---

## PART A — Learn the Swagger screen (2 minutes)

1. Open Chrome and go to: **http://localhost:8080/swagger-ui.html**
2. At the **top right** there is a box called **Select a definition**. It shows **1. Identity Service (Auth & Users)**.
   - Click it to switch services: Identity, Product, Order, Cart, Payment, Fulfillment, Notification.
3. Below the title, on the **right side**, there is a green button **Authorize** 🔓. You'll use it to log in.
4. Lower on the page are grey headings such as **auth-controller** and **user-controller**. These are sections.
5. Under each heading are coloured rows:
   - **Green** = POST (send data)
   - **Blue** = GET (read data)
   - **Orange** = PUT (update)
   - **Red** = DELETE (remove)

**Running any endpoint always works the same way:**

| # | Do this |
|---|---|
| a | Click the coloured row. It opens. |
| b | On the **right**, click **Try it out**. |
| c | If there's a big box called **Request body**, delete what's inside and paste the JSON from this guide. |
| d | If there are small boxes like **id** or **publish**, type the value. |
| e | Click the long blue **Execute** button. |
| f | Scroll down to **Server response**. **Code** is the result (200 = OK), and **Response body** is the data. |

---

## PART B — The demo

### STEP 1 — Show the services are running
1. Open a new tab and go to **http://localhost:8761**
2. Scroll to **Instances currently registered with Eureka**.
3. Show the list: API-GATEWAY, IDENTITY-SERVICE, PRODUCT-SERVICE, CART-SERVICE, ORDER-SERVICE, PAYMENT-SERVICE, FULFILLMENT-SERVICE, NOTIFICATION-SERVICE. All are **UP**.

> 🗣 **Say:** "Every feature is its own microservice, and they all register here automatically."

Go back to the Swagger tab.

---

### STEP 2 — Create a customer account
1. Top right, **Select a definition** → **1. Identity Service (Auth & Users)**.
2. Scroll to the **auth-controller** section.
3. Click the green row **POST /api/v1/auth/register**.
4. Click **Try it out** (right side).
5. In the **Request body** box, delete everything and paste:
```json
{
  "email": "alice@example.com",
  "password": "Alice@123",
  "fullName": "Alice",
  "role": "CUSTOMER"
}
```
6. Click the blue **Execute** button.
7. Scroll down to **Server response** → **Code: 200**. ✅ The account is created.
8. Click **Execute** again → **Code: 409**. ✅ The same email can't register twice.

---

### STEP 3 — Log in and copy the token
1. In the same **auth-controller** section, click the green row **POST /api/v1/auth/login**.
2. Click **Try it out**.
3. In **Request body**, paste:
```json
{
  "email": "alice@example.com",
  "password": "Alice@123"
}
```
4. Click **Execute** → **Code: 200**.
5. In **Response body**, find `"token": "eyJhbGciOi...`.
6. **Copy only the long text between the quotes** after `"token":`. Don't include the quotes.

### STEP 4 — Authorize (log in inside Swagger)
1. Scroll to the **top** of the page.
2. Click the green **Authorize** 🔓 button (right side).
3. A popup opens. In the **Value** box, paste the token.
4. Click **Authorize**, then **Close**.
5. The lock icons now look closed 🔒. You're logged in as **Alice**.

> 🗣 **Say:** "Login gives a JWT token. Every protected request sends it, and it expires after 15 minutes."

---

### STEP 5 — Show that security works
1. Top right, **Select a definition** → **3. Order Service**.
2. Find the blue row **GET /api/v1/orders/admin** and click it.
3. Click **Try it out**, then **Execute**.
4. **Code: 403**. ✅ Alice is a customer, so she isn't allowed on admin pages.

> 🗣 **Say:** "Access depends on the role inside the token: CUSTOMER, VENDOR or ADMIN."

---

### STEP 6 — Create a vendor account
1. Top: **Authorize** → click **Logout** → **Close**.
2. **Select a definition** → **1. Identity Service (Auth & Users)**.
3. **auth-controller** → green row **POST /api/v1/auth/register** → **Try it out**.
4. Paste:
```json
{
  "email": "bob@example.com",
  "password": "Vendor@123",
  "fullName": "Bob",
  "role": "VENDOR",
  "storeName": "Bob Store"
}
```
5. **Execute** → **Code: 200**. ✅ Bob's store now needs admin approval.

---

### STEP 7 — Log in as admin and approve Bob
1. **auth-controller** → **POST /api/v1/auth/login** → **Try it out** → paste:
```json
{
  "email": "admin@bytevault.com",
  "password": "AdminPass123!"
}
```
2. **Execute**, then copy the `token`.
3. Scroll to the top → **Authorize** → paste the token → **Authorize** → **Close**. You're now the admin.
4. Scroll to the **admin-vendor-controller** section.
5. Click the blue row **GET /api/v1/admin/vendors/pending** → **Try it out** → **Execute**.
6. In **Response body**, find `bob@example.com` and copy the **`"id"`** value **just above it**, e.g. `a88908e1-ea02-...`.
   ⚠️ Copy `"id"`, **not** `"userId"`.
7. Click the green row **POST /api/v1/admin/vendors/{id}/approve** → **Try it out**.
8. Paste the id into the **id** box → **Execute**.
9. **Code: 200**, and the response shows `"status": "APPROVED"`. ✅

---

### STEP 8 — Vendor adds a product
1. **auth-controller** → **POST /api/v1/auth/login** → **Try it out** → paste:
```json
{
  "email": "bob@example.com",
  "password": "Vendor@123"
}
```
2. **Execute** → copy the `token`.
3. Top: **Authorize** → **Logout** → paste Bob's token → **Authorize** → **Close**. You're now Bob.
4. **Select a definition** → **2. Product Service**.
5. Scroll to **vendor-product-controller** → click the green row **POST /api/v1/products/vendor** → **Try it out**.
6. In the small **publish** box, choose **true**.
7. In **Request body**, paste:
```json
{
  "name": "Spring Boot Handbook",
  "description": "PDF guide",
  "price": 149,
  "currency": "INR",
  "productType": "DIGITAL"
}
```
8. **Execute** → **Code: 201**. ✅ The product is created and published.
9. In **Response body**, copy the **`"id"`**. This is the **PRODUCT ID**. Paste it into Notepad; you'll need it again.

### STEP 9 — Admin uploads the product file
1. Top: **Authorize** → **Logout** → paste the **admin token** from Step 7 → **Authorize** → **Close**.
2. Still in **2. Product Service**, scroll to **admin-product-controller**.
3. Click the green row **POST /api/v1/products/{id}/assets** → **Try it out**.
4. **id** box: paste the PRODUCT ID.
5. **file**: click **Choose File** and pick any small PDF or TXT file.
6. **Execute** → **Code: 200**. ✅ The product now has a downloadable file.

---

### STEP 10 — Customer buys the product
**Log in as Alice again:**
1. **Select a definition** → **1. Identity Service** → **POST /api/v1/auth/login** → **Try it out** → paste:
```json
{
  "email": "alice@example.com",
  "password": "Alice@123"
}
```
2. **Execute** → copy the `token`.
3. Top: **Authorize** → **Logout** → paste Alice's token → **Authorize** → **Close**.

**Add to cart:**

4. **Select a definition** → **4. Cart Service** → green row **POST /api/v1/cart/items** → **Try it out** → paste the JSON below (put your PRODUCT ID in place of `PASTE-PRODUCT-ID`):
```json
{
  "productId": "PASTE-PRODUCT-ID",
  "quantity": 1
}
```
5. **Execute** → **Code: 200**. ✅

**Place the order:**

6. **Select a definition** → **3. Order Service** → green row **POST /api/v1/orders** → **Try it out** → paste:
```json
{
  "items": [
    { "productId": "PASTE-PRODUCT-ID", "quantity": 1 }
  ]
}
```
7. **Execute** → **Code: 200**, with `"status": "PENDING"` and `"totalAmount": 149`.
8. Copy the **`"id"`** at the top of `data`. This is the **ORDER ID**; save it in Notepad.

> 🗣 **Say:** "The price comes from the product service. The customer can't change it."

---

### STEP 11 — Pay
1. **Select a definition** → **5. Payment Service**.
2. Click the green row **POST /api/v1/payments/create-order** → **Try it out** → paste (put your ORDER ID in):
```json
{
  "amount": 149,
  "currency": "INR",
  "receipt": "PASTE-ORDER-ID"
}
```
3. **Execute** → **Code: 200**. Copy the **`"orderId"`** value (it starts with `order_mock_`).
4. Click the green row **POST /api/v1/payments/verify** → **Try it out** → paste:
```json
{
  "razorpayOrderId": "PASTE-order_mock-VALUE",
  "razorpayPaymentId": "pay_demo_1",
  "razorpaySignature": "sandbox",
  "dbOrderId": "PASTE-ORDER-ID",
  "amount": 149
}
```
5. **Execute** → **Code: 200**, `"status": "SUCCESS"`. ✅
6. To check: **Select a definition** → **3. Order Service** → blue row **GET /api/v1/orders/{id}** → **Try it out** → paste the ORDER ID in **id** → **Execute**. It shows `"status": "PAID"`. ✅

---

### STEP 12 — Download the product
1. **Select a definition** → **6. Fulfillment Service**.
2. Click the blue row **GET /api/v1/downloads/{productId}** → **Try it out**.
3. **productId** box: paste the PRODUCT ID → **Execute**.
4. **Code: 200**. Copy the `"downloadUrl"` link (without the quotes).
5. Paste it into a new browser tab → the file downloads. ✅

> 🗣 **Say:** "Only someone who bought the product gets this link, and the link expires."

---

### STEP 13 — Vendor sees earnings
1. Log in as **Bob** (Step 8, points 1–3) and **Authorize** with his token.
2. **Select a definition** → **5. Payment Service** → blue row **GET /api/v1/payments/vendor/earnings** → **Try it out** → **Execute**.
3. The response shows `grossEarnings: 149`, `platformFees: 14.9`, `netEarnings: 134.1`. ✅

> 🗣 **Say:** "The vendor gets 90% and the platform keeps 10%."

---

### STEP 14 — Admin refunds the order
1. **Authorize** with the **admin token** (log in again as in Step 7 if it expired).
2. **5. Payment Service** → green row **POST /api/v1/payments/refund** → **Try it out** → paste:
```json
{
  "orderId": "PASTE-ORDER-ID",
  "amount": 149,
  "reason": "Customer request"
}
```
3. **Execute** → **Code: 200**. ✅
4. **Authorize** as **Alice** again and repeat **Step 12** → now **Code: 403**. ✅ Her access was removed after the refund.

**🎉 Demo finished.**

---

## If something goes wrong

| Problem | What to do |
|---|---|
| **Code 401** on a step that worked before | The token expired (15 minutes). Log in again and **Authorize** with the new token. |
| **Code 409** when registering | The email already exists. Use a new one, e.g. `alice2@example.com`. |
| **Code 503** | Services just started. Wait 30 seconds and click **Execute** again. |
| **Code 404** on approve | You copied `userId`. Copy the `"id"` instead. |
| Can't find an endpoint | Press **Ctrl + F** and type part of the path, e.g. `payments/verify`. |
| The **Try it out** button is missing | It's already open. Look for **Cancel** in the same place; you can type directly. |
