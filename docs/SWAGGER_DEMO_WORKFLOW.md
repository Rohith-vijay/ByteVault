# ByteVault Microservices Platform — End-to-End Swagger UI Review Demo Guide

**Target Evaluation:** Review 2 • Academic Viva & Project Demonstration  
**Central Ingress Gateway:** `http://localhost:8080`  
**Aggregated Swagger UI URL:** [http://localhost:8080/swagger-ui.html](http://localhost:8080/swagger-ui.html)  
**Eureka Service Discovery Registry:** [http://localhost:8761](http://localhost:8761)  

---

## 1. Quick Startup Instructions

### Option A: Using Spring Tool Suite (STS) / IDE
1. In STS **Boot Dashboard** (bottom-left window), start:
   - `discovery-server` (Port 8761)
   - `config-server` (Port 8888)
   - `identity-service`, `product-service`, `cart-service`, `order-service`, `payment-service`, `fulfillment-service`
   - `api-gateway` (Port 8080)

### Option B: Using the Automated PowerShell Script
Run in PowerShell:
```powershell
.\backend\run-all-services.ps1
```

Once running, open your browser to **`http://localhost:8080/swagger-ui.html`**.

---

## 2. Navigating the Multi-Service Swagger UI

The Spring Cloud API Gateway aggregates all microservice specifications into a single dashboard.

1. In the **top-right corner**, locate the dropdown menu labeled **"Select a definition"**.
2. Switch between services dynamically:
   - `1. Identity Service (Auth & Users)`
   - `2. Product Service`
   - `3. Order Service`
   - `4. Cart Service`
   - `5. Payment Service`
   - `6. Fulfillment Service`
   - `7. Notification Service`
3. Click the green **`Authorize` 🔓** button at the top whenever an endpoint requires authentication.

---

## 3. Step-by-Step Viva Demonstration Workflow

### Step 1: User Registration
* **Service Dropdown:** `1. Identity Service (Auth & Users)`
* **HTTP Method & Path:** `POST /api/v1/auth/register`
* **Purpose:** Register a new customer account and hash credentials using BCrypt.
* **Headers:**
  ```http
  Content-Type: application/json
  ```
* **Request Body (JSON):**
  ```json
  {
    "email": "alex.turner@bytevault.com",
    "password": "Password123!",
    "fullName": "Alex Turner",
    "role": "CUSTOMER"
  }
  ```
* **Expected Response:** `200 OK`
  ```json
  {
    "token": "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJhbGV4LnR1cm5lckBieXRldmF1bHQuY29tIiwiaWQiOiJmOGIyOTY5Yy05Nzc2LTQ0NjMtOTRhNC1lM2ZhZjg5YTFjMWYiLCJyb2xlcyI6WyJST0xFX0NVU1RPTUVSIl19...",
    "refreshToken": "d87a91bf-a3d2-43bb-a8bb-e59048a1d120",
    "userId": "f8b2969c-9776-4463-94a4-e3faf89a1c1f",
    "email": "alex.turner@bytevault.com",
    "role": "CUSTOMER"
  }
  ```

---

### Step 2: Login & Swagger Authorization
* **Service Dropdown:** `1. Identity Service (Auth & Users)`
* **HTTP Method & Path:** `POST /api/v1/auth/login`
* **Request Body (JSON):**
  ```json
  {
    "email": "alex.turner@bytevault.com",
    "password": "Password123!"
  }
  ```
* **Response Structure:** Look under `data.token`:
  ```json
  {
    "success": true,
    "data": {
      "token": "eyJhbGciOiJIUzI1NiJ9...",
      "role": "CUSTOMER"
    }
  }
  ```
* **Action in Swagger:**
  1. Copy the `token` string from inside `data.token`.
  2. Click the green **`Authorize` 🔓** button at the very top of Swagger UI.
  3. Paste the token into the `Value` box (both `eyJhbGci...` or `Bearer eyJhbGci...` are supported).
  4. Click **Authorize** ➔ **Close**. (A closed lock 🔒 confirms your token is active).

---

### Step 3: Browse Published Catalog
* **Service Dropdown:** `2. Product Service`
* **Important:** Under the Swagger tags, expand **`product-controller`** (do NOT click `vendor-product-controller` or `admin-product-controller`, as those require Vendor/Admin approval).
* **HTTP Method & Path:** `GET /api/v1/products`
* **Action:**
  1. Click **Try it out**.
  2. Leave query parameters (`search`, `type`, `categoryId`) empty.
  3. Click **Execute**.
* **Expected Response:** `200 OK` (Returns all 49 preloaded products):
  ```json
  {
    "success": true,
    "message": "Operation successful",
    "data": [
      {
        "id": "d7cf5584-bc84-4f6c-aa2c-b9794b3a5bcc",
        "name": "ByteVault Titanium Hardware Key",
        "description": "Military-grade FIDO2 / WebAuthn dual-interface security hardware key with tamper-proof enclave.",
        "price": 79.99,
        "currency": "INR",
        "productType": "PHYSICAL",
        "status": "PUBLISHED",
        "categoryName": "Hardware & Security"
      },
      {
        "id": "bcea9a84-25ce-4e46-a195-db7193a5ffb4",
        "name": "Cloud Architecture Handbook (PDF)",
        "description": "Complete 600-page engineering guide covering high-scale microservices, event-driven architectures, and distributed security.",
        "price": 29.99,
        "currency": "INR",
        "productType": "DIGITAL",
        "status": "PUBLISHED",
        "categoryName": "E-Books"
      }
    ]
  }
  ```
* **Action:** Copy one `id` (e.g. `bcea9a84-25ce-4e46-a195-db7193a5ffb4` or `d7cf5584-bc84-4f6c-aa2c-b9794b3a5bcc`) for the cart and checkout steps.

---

### Step 4: Add Product to Cart
* **Service Dropdown:** `4. Cart Service`
* **HTTP Method & Path:** `POST /api/v1/cart/items`
* **Headers:** Automatically sent via Swagger Bearer token
* **Request Body (JSON):**
  ```json
  {
    "productId": "bcea9a84-25ce-4e46-a195-db7193a5ffb4",
    "quantity": 1
  }
  ```
* **Expected Response:** `200 OK`
  ```json
  {
    "success": true,
    "message": "Item added to cart",
    "data": {
      "userId": "246696dd-f639-4027-b349-2999f9ea3d90",
      "items": [
        {
          "productId": "bcea9a84-25ce-4e46-a195-db7193a5ffb4",
          "productName": "Cloud Architecture Handbook (PDF)",
          "unitPrice": 29.99,
          "quantity": 1,
          "subtotal": 29.99
        }
      ],
      "totalAmount": 29.99
    }
  }
  ```

---

### Step 5: Checkout & Order Creation
* **Service Dropdown:** `3. Order Service`
* **HTTP Method & Path:** `POST /api/v1/orders`
* **Request Body (JSON):**
  ```json
  {
    "items": [
      {
        "productId": "bcea9a84-25ce-4e46-a195-db7193a5ffb4",
        "quantity": 1
      }
    ],
    "customerEmail": "alex.turner@bytevault.com",
    "customerName": "Alex Turner",
    "shippingAddress": "Online Digital Delivery"
  }
  ```
* **Expected Response:** `200 OK`
  ```json
  {
    "success": true,
    "message": "Order created successfully",
    "data": {
      "id": "e4b901a2-c7d8-4f11-92ab-112233445566",
      "orderNumber": "ORD-1793380522-2DB1",
      "userId": "f8b2969c-9776-4463-94a4-e3faf89a1c1f",
      "status": "PENDING",
      "totalAmount": 49.99,
      "orderType": "DIGITAL"
    }
  }
  ```
* **Action:** Copy the `id` from `data.id` (e.g. `e4b901a2-c7d8-4f11-92ab-112233445566`).

---

### Step 6: Create Payment Order
* **Service Dropdown:** `5. Payment Service`
* **HTTP Method & Path:** `POST /api/v1/payments/create-order`
* **Request Body (JSON):**
  ```json
  {
    "orderId": "e4b901a2-c7d8-4f11-92ab-112233445566",
    "amount": 49.99,
    "currency": "INR"
  }
  ```
* **Expected Response:** `200 OK`
  ```json
  {
    "paymentOrderId": "order_BV_98741029384",
    "razorpayKeyId": "rzp_test_placeholder_key",
    "amount": 49.99,
    "currency": "INR",
    "status": "CREATED"
  }
  ```

---

### Step 7: Complete Payment Verification
* **Service Dropdown:** `5. Payment Service`
* **HTTP Method & Path:** `POST /api/v1/payments/verify`
* **Purpose:** Simulates the Razorpay signature verification and triggers order status update (`PAID`) and Transactional Outbox event publishing.
* **Request Body (JSON):**
  ```json
  {
    "orderId": "e4b901a2-c7d8-4f11-92ab-112233445566",
    "razorpayOrderId": "order_BV_98741029384",
    "razorpayPaymentId": "pay_98741029384",
    "razorpaySignature": "simulated_valid_signature_hash"
  }
  ```
* **Expected Response:** `200 OK`
  ```json
  {
    "success": true,
    "message": "Payment verified and order status updated to PAID",
    "orderId": "e4b901a2-c7d8-4f11-92ab-112233445566",
    "status": "SUCCESS"
  }
  ```

---

### Step 8: View Digital Entitlements
* **Service Dropdown:** `6. Fulfillment Service`
* **HTTP Method & Path:** `GET /api/v1/entitlements`
* **Purpose:** Confirms that the payment event was received and the user has been granted access to the digital asset.
* **Expected Response:** `200 OK`
  ```json
  {
    "success": true,
    "message": "Entitlements retrieved successfully",
    "data": [
      {
        "id": "77112233-4455-6677-8899-aabbccddeeff",
        "userId": "f8b2969c-9776-4463-94a4-e3faf89a1c1f",
        "productId": "11111111-1111-1111-1111-111111111111",
        "orderId": "e4b901a2-c7d8-4f11-92ab-112233445566",
        "status": "ACTIVE",
        "licenseKey": "BV-PRO-2026-9874-AC41"
      }
    ]
  }
  ```

---

### Step 9: Generate HMAC-Signed Temporary Download URL
* **Service Dropdown:** `6. Fulfillment Service`
* **HTTP Method & Path:** `GET /api/v1/downloads/11111111-1111-1111-1111-111111111111`
* **Purpose:** Generates a secure, time-limited presigned download link for the digital file.
* **Expected Response:** `200 OK`
  ```json
  {
    "success": true,
    "data": {
      "downloadUrl": "http://localhost:8080/api/v1/products/assets/download?key=assets/11111111-1111-1111-1111-111111111111/handbook.pdf&expires=1793384500&signature=d98f7e2a4b1c...",
      "expiresInSeconds": 900,
      "licenseKey": "BV-PRO-2026-9874-AC41"
    }
  }
  ```

---

## 4. Key Security & Boundary Demonstrations for Reviewers

Show these tests to prove **10/10 in Rubrics 3 & 4 (Security & Integration)**:

| What to Demonstrate | Action in Swagger | Expected Error Response | Rubric Justification |
|:---|:---|:---:|:---|
| **Expired / Tampered Token** | Change a character in the JWT token in the `Authorize` dialog and invoke any protected endpoint. | **`401 Unauthorized`** (JWT signature mismatch) | **Rubric 3**: Robust JWT validation. |
| **Direct Microservice Bypass** | Make a `curl` request directly to `http://localhost:8087/api/v1/orders` without passing through the API Gateway (`8080`). | **`403 Forbidden`** (Missing `X-Gateway-Secret`) | **Rubric 3 & 4**: Perimeter zero-trust architecture. |
| **IDOR Protection** | Log in as Customer B and try to invoke `GET /api/v1/orders/{orderId}` belonging to Customer A. | **`403 Forbidden`** (Access Denied / Not Order Owner) | **Rubric 3**: Tenant isolation & object-level security. |
| **Rate Limiter Defense** | Rapidly execute 15 requests within 1 second on `/api/v1/auth/login`. | **`429 Too Many Requests`** | **Rubric 4**: Distributed token bucket rate limiting. |

