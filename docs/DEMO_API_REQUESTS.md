# ByteVault — Complete API Demo: every request & response (JSON)

_Generated from a **real run** (`tools/demo-requests.ps1`, 2026-11-28 13:20 UTC). Every request went through the API Gateway, and every response below is what the server actually returned. Run-specific values are shown as placeholders such as `<PRODUCT_ID>`; use the values from your own responses. Long lists are cut to 2 items, and JWTs are shortened._

- **Swagger UI:** http://localhost:8080/swagger-ui.html
- **Eureka:** http://localhost:8761
- **Every request goes to:** `http://localhost:8080` (the API Gateway)

## How to run a request in Swagger
1. Open **http://localhost:8080/swagger-ui.html**.
2. **Select a definition** (top right): pick the service from the step's **Swagger** line.
3. Expand the **section** (e.g. `auth-controller`), click the endpoint, then click **Try it out**.
4. Fill the path or query fields, paste the **Request JSON**, then click **Execute**.
5. For steps marked **Auth: … token**:
   1. Copy `data.token` from that user's login response.
   2. Click **Authorize**, paste the token (without `Bearer`), then click **Authorize** and **Close**.
   3. To switch user, click **Authorize → Logout** and paste the other token.
6. Leave the optional `X-User-Id` / `X-User-Roles` header fields empty.

## How to run the same request from PowerShell
Each step has a ready **PowerShell** command. Set these variables first from your own login responses:
```powershell
$ADMIN_TOKEN = "<data.token from step 1>"
$ALICE_TOKEN = "<data.token from Alice's login>"
$BOB_TOKEN   = "<data.token from Bob's login>"
$PRODUCT_ID  = "<data.id from the create-product step>"
$ORDER_ID    = "<data.id from the create-order step>"
```
Set the other `$…` variables the same way, when a step first returns them. PowerShell raises an error for 4xx responses; that's expected for the negative tests, and the status is shown in the error.

Or run **all steps automatically**:
```powershell
powershell -ExecutionPolicy Bypass -File tools\demo-requests.ps1
```

---

## Part 1 — Registration & authentication

### 1. Login as ADMIN (seeded)

| | |
|---|---|
| **Swagger** | `1. Identity Service (Auth & Users)` → `auth-controller` → **POST** `/api/v1/auth/login` |
| **Request** | `POST http://localhost:8080/api/v1/auth/login` |
| **Auth** | none (public) |
| **Expected** | 200 |
| **Actual status** | **200** |

**Request JSON**
```json
{
  "password": "<ADMIN_PASSWORD>",
  "email": "admin@bytevault.com"
}
```
**PowerShell**
```powershell
$body = @"
{
  "password": "$ADMIN_PASSWORD",
  "email": "admin@bytevault.com"
}
"@
Invoke-RestMethod -Method POST -Uri "http://localhost:8080/api/v1/auth/login" -ContentType "application/json" -Body $body | ConvertTo-Json -Depth 10
```
**Response JSON (actual)**
```json
{
  "success": true,
  "message": "Operation successful",
  "data": {
    "token": "<ADMIN_TOKEN>",
    "refreshToken": "055209a8-9cc2-4691-a744-f097afd93e61",
    "userId": "e066e612-1df9-4fc3-9946-65cb0db99d9a",
    "email": "admin@bytevault.com",
    "role": "ADMIN",
    "fullName": null
  },
  "timestamp": "2026-11-28T18:50:14.2629004",
  "status": 200
}
```

### 2. Register CUSTOMER

| | |
|---|---|
| **Swagger** | `1. Identity Service (Auth & Users)` → `auth-controller` → **POST** `/api/v1/auth/register` |
| **Request** | `POST http://localhost:8080/api/v1/auth/register` |
| **Auth** | none (public) |
| **Expected** | 200 |
| **Actual status** | **200** |

**Request JSON**
```json
{
  "email": "<ALICE_EMAIL>",
  "fullName": "Alice Customer",
  "password": "Alice@123",
  "role": "CUSTOMER"
}
```
**PowerShell**
```powershell
$body = @"
{
  "email": "$ALICE_EMAIL",
  "fullName": "Alice Customer",
  "password": "Alice@123",
  "role": "CUSTOMER"
}
"@
Invoke-RestMethod -Method POST -Uri "http://localhost:8080/api/v1/auth/register" -ContentType "application/json" -Body $body | ConvertTo-Json -Depth 10
```
**Response JSON (actual)**
```json
{
  "success": true,
  "message": "Operation successful",
  "data": {
    "token": "eyJhbGciOiJIUzI1NiJ9.eyJ...<JWT>",
    "refreshToken": "3a0815f0-3243-401e-8595-24c7d04785d3",
    "userId": "<ALICE_USER_ID>",
    "email": "<ALICE_EMAIL>",
    "role": "CUSTOMER",
    "fullName": "Alice Customer"
  },
  "timestamp": "2026-11-28T18:50:14.8535513",
  "status": 200
}
```

### 3. Register same email again

| | |
|---|---|
| **Swagger** | `1. Identity Service (Auth & Users)` → `auth-controller` → **POST** `/api/v1/auth/register` |
| **Request** | `POST http://localhost:8080/api/v1/auth/register` |
| **Auth** | none (public) |
| **Expected** | 409 Conflict |
| **Actual status** | **409** |

**Request JSON**
```json
{
  "email": "<ALICE_EMAIL>",
  "password": "Alice@123",
  "role": "CUSTOMER"
}
```
**PowerShell**
```powershell
$body = @"
{
  "email": "$ALICE_EMAIL",
  "password": "Alice@123",
  "role": "CUSTOMER"
}
"@
Invoke-RestMethod -Method POST -Uri "http://localhost:8080/api/v1/auth/register" -ContentType "application/json" -Body $body | ConvertTo-Json -Depth 10
```
**Response JSON (actual)**
```json
{
  "success": false,
  "message": "Email already registered: <ALICE_EMAIL>",
  "timestamp": "2026-11-28T18:50:14.9263477",
  "status": 409
}
```

### 4. Register invalid data

| | |
|---|---|
| **Swagger** | `1. Identity Service (Auth & Users)` → `auth-controller` → **POST** `/api/v1/auth/register` |
| **Request** | `POST http://localhost:8080/api/v1/auth/register` |
| **Auth** | none (public) |
| **Expected** | 400 + field errors |
| **Actual status** | **400** |

**Request JSON**
```json
{
  "password": "1",
  "email": "not-an-email"
}
```
**PowerShell**
```powershell
$body = @"
{
  "password": "1",
  "email": "not-an-email"
}
"@
Invoke-RestMethod -Method POST -Uri "http://localhost:8080/api/v1/auth/register" -ContentType "application/json" -Body $body | ConvertTo-Json -Depth 10
```
**Response JSON (actual)**
```json
{
  "success": false,
  "message": "Validation failed",
  "errors": {
    "password": "Password must be at least 6 characters",
    "email": "Invalid email format"
  },
  "timestamp": "2026-11-28T18:50:14.9999992",
  "status": 400
}
```

### 5. Self-register as ADMIN

| | |
|---|---|
| **Swagger** | `1. Identity Service (Auth & Users)` → `auth-controller` → **POST** `/api/v1/auth/register` |
| **Request** | `POST http://localhost:8080/api/v1/auth/register` |
| **Auth** | none (public) |
| **Expected** | 403 |
| **Actual status** | **403** |

**Request JSON**
```json
{
  "email": "hacker.185013@example.com",
  "password": "Hacker@123",
  "role": "ADMIN"
}
```
**PowerShell**
```powershell
$body = @"
{
  "email": "hacker.185013@example.com",
  "password": "Hacker@123",
  "role": "ADMIN"
}
"@
Invoke-RestMethod -Method POST -Uri "http://localhost:8080/api/v1/auth/register" -ContentType "application/json" -Body $body | ConvertTo-Json -Depth 10
```
**Response JSON (actual)**
```json
{
  "success": false,
  "message": "Access denied: Direct registration of administrator accounts is strictly forbidden.",
  "timestamp": "2026-11-28T18:50:15.0256308",
  "status": 403
}
```

### 6. Login as CUSTOMER

| | |
|---|---|
| **Swagger** | `1. Identity Service (Auth & Users)` → `auth-controller` → **POST** `/api/v1/auth/login` |
| **Request** | `POST http://localhost:8080/api/v1/auth/login` |
| **Auth** | none (public) |
| **Expected** | 200 + JWT |
| **Actual status** | **200** |

**Request JSON**
```json
{
  "password": "Alice@123",
  "email": "<ALICE_EMAIL>"
}
```
**PowerShell**
```powershell
$body = @"
{
  "password": "Alice@123",
  "email": "$ALICE_EMAIL"
}
"@
Invoke-RestMethod -Method POST -Uri "http://localhost:8080/api/v1/auth/login" -ContentType "application/json" -Body $body | ConvertTo-Json -Depth 10
```
**Response JSON (actual)**
```json
{
  "success": true,
  "message": "Operation successful",
  "data": {
    "token": "eyJhbGciOiJIUzI1NiJ9.eyJ...<JWT>",
    "refreshToken": "920c312f-2a45-4a97-880d-c6dca613439c",
    "userId": "<ALICE_USER_ID>",
    "email": "<ALICE_EMAIL>",
    "role": "CUSTOMER",
    "fullName": "Alice Customer"
  },
  "timestamp": "2026-11-28T18:50:15.5355966",
  "status": 200
}
```

### 7. Login with wrong password

| | |
|---|---|
| **Swagger** | `1. Identity Service (Auth & Users)` → `auth-controller` → **POST** `/api/v1/auth/login` |
| **Request** | `POST http://localhost:8080/api/v1/auth/login` |
| **Auth** | none (public) |
| **Expected** | 401 |
| **Actual status** | **401** |

**Request JSON**
```json
{
  "password": "WrongPass1",
  "email": "<ALICE_EMAIL>"
}
```
**PowerShell**
```powershell
$body = @"
{
  "password": "WrongPass1",
  "email": "$ALICE_EMAIL"
}
"@
Invoke-RestMethod -Method POST -Uri "http://localhost:8080/api/v1/auth/login" -ContentType "application/json" -Body $body | ConvertTo-Json -Depth 10
```
**Response JSON (actual)**
```json
{
  "success": false,
  "message": "Invalid email or password",
  "timestamp": "2026-11-28T18:50:16.0720642",
  "status": 401
}
```

### 8. Refresh token

| | |
|---|---|
| **Swagger** | `1. Identity Service (Auth & Users)` → `auth-controller` → **POST** `/api/v1/auth/refresh` |
| **Request** | `POST http://localhost:8080/api/v1/auth/refresh` |
| **Auth** | none (public) |
| **Path/query fields** | refresh_token (cookie) |
| **Expected** | 200 + new JWT |
| **Actual status** | **200** |

**Request JSON**
```json
{
  "refreshToken": "920c312f-2a45-4a97-880d-c6dca613439c"
}
```
**PowerShell**
```powershell
$body = @"
{
  "refreshToken": "920c312f-2a45-4a97-880d-c6dca613439c"
}
"@
Invoke-RestMethod -Method POST -Uri "http://localhost:8080/api/v1/auth/refresh" -ContentType "application/json" -Body $body | ConvertTo-Json -Depth 10
```
**Response JSON (actual)**
```json
{
  "success": true,
  "message": "Operation successful",
  "data": {
    "token": "<ALICE_TOKEN>",
    "refreshToken": "<ALICE_REFRESH_TOKEN>",
    "userId": "<ALICE_USER_ID>",
    "email": "<ALICE_EMAIL>",
    "role": "CUSTOMER",
    "fullName": null
  },
  "timestamp": "2026-11-28T18:50:16.1078087",
  "status": 200
}
```

### 9. Get my profile with token

| | |
|---|---|
| **Swagger** | `1. Identity Service (Auth & Users)` → `user-controller` → **GET** `/api/v1/users/me` |
| **Request** | `GET http://localhost:8080/api/v1/users/me` |
| **Auth** | CUSTOMER token (Alice) |
| **Path/query fields** | — |
| **Expected** | 200 |
| **Actual status** | **200** |

**Request JSON:** none (no request body)

**PowerShell**
```powershell
Invoke-RestMethod -Method GET -Uri "http://localhost:8080/api/v1/users/me" -Headers @{ Authorization = "Bearer $ALICE_TOKEN" } | ConvertTo-Json -Depth 10
```
**Response JSON (actual)**
```json
{
  "success": true,
  "message": "User profile retrieved successfully",
  "data": {
    "id": "b341c782-a124-434b-9cbd-a45e0fc061b1",
    "userId": "<ALICE_USER_ID>",
    "email": "<ALICE_EMAIL>",
    "fullName": "Alice Customer",
    "firstName": "Alice",
    "lastName": "Customer",
    "phone": null,
    "avatarUrl": null,
    "address": null,
    "city": null,
    "state": null,
    "postalCode": null,
    "country": null
  },
  "timestamp": "2026-11-28T18:50:16.1819729",
  "status": 200
}
```

## Part 2 — Security

### 10. Protected endpoint WITHOUT token

| | |
|---|---|
| **Swagger** | `3. Order Service` → `order-controller` → **GET** `/api/v1/orders/{id}` |
| **Request** | `GET http://localhost:8080/api/v1/orders/my` |
| **Auth** | none (public) |
| **Path/query fields** | id (path) |
| **Expected** | 401 |
| **Actual status** | **401** |

**Request JSON:** none (no request body)

**PowerShell**
```powershell
Invoke-RestMethod -Method GET -Uri "http://localhost:8080/api/v1/orders/my" | ConvertTo-Json -Depth 10
```
**Response:** HTTP 401

### 11. CUSTOMER calls ADMIN endpoint

| | |
|---|---|
| **Swagger** | `3. Order Service` → `order-controller` → **GET** `/api/v1/orders/{id}` |
| **Request** | `GET http://localhost:8080/api/v1/orders/admin` |
| **Auth** | CUSTOMER token (Alice) |
| **Path/query fields** | id (path) |
| **Expected** | 403 |
| **Actual status** | **403** |

**Request JSON:** none (no request body)

**PowerShell**
```powershell
Invoke-RestMethod -Method GET -Uri "http://localhost:8080/api/v1/orders/admin" -Headers @{ Authorization = "Bearer $ALICE_TOKEN" } | ConvertTo-Json -Depth 10
```
**Response JSON (actual)**
```json
{
  "success": false,
  "message": "Access denied: Access Denied",
  "timestamp": "2026-11-28T18:50:16.2601823",
  "status": 403
}
```

## Part 3 — Vendor onboarding & admin approval

### 12. Register VENDOR (status PENDING)

| | |
|---|---|
| **Swagger** | `1. Identity Service (Auth & Users)` → `auth-controller` → **POST** `/api/v1/auth/register` |
| **Request** | `POST http://localhost:8080/api/v1/auth/register` |
| **Auth** | none (public) |
| **Expected** | 200 |
| **Actual status** | **200** |

**Request JSON**
```json
{
  "password": "Vendor@123",
  "fullName": "Bob Vendor",
  "storeDescription": "Digital handbooks",
  "storeName": "Bob Blueprints 185013",
  "email": "<BOB_EMAIL>",
  "role": "VENDOR",
  "supportEmail": "<BOB_EMAIL>"
}
```
**PowerShell**
```powershell
$body = @"
{
  "password": "Vendor@123",
  "fullName": "Bob Vendor",
  "storeDescription": "Digital handbooks",
  "storeName": "Bob Blueprints 185013",
  "email": "$BOB_EMAIL",
  "role": "VENDOR",
  "supportEmail": "$BOB_EMAIL"
}
"@
Invoke-RestMethod -Method POST -Uri "http://localhost:8080/api/v1/auth/register" -ContentType "application/json" -Body $body | ConvertTo-Json -Depth 10
```
**Response JSON (actual)**
```json
{
  "success": true,
  "message": "Operation successful",
  "data": {
    "token": "eyJhbGciOiJIUzI1NiJ9.eyJ...<JWT>",
    "refreshToken": "b5f0974f-f637-47ca-bbcf-9d4b508f2db8",
    "userId": "ef3128d7-ed28-43e1-8e85-b22e796128c9",
    "email": "<BOB_EMAIL>",
    "role": "VENDOR",
    "fullName": "Bob Vendor"
  },
  "timestamp": "2026-11-28T18:50:16.7802828",
  "status": 200
}
```

### 13. Login as VENDOR

| | |
|---|---|
| **Swagger** | `1. Identity Service (Auth & Users)` → `auth-controller` → **POST** `/api/v1/auth/login` |
| **Request** | `POST http://localhost:8080/api/v1/auth/login` |
| **Auth** | none (public) |
| **Expected** | 200 |
| **Actual status** | **200** |

**Request JSON**
```json
{
  "password": "Vendor@123",
  "email": "<BOB_EMAIL>"
}
```
**PowerShell**
```powershell
$body = @"
{
  "password": "Vendor@123",
  "email": "$BOB_EMAIL"
}
"@
Invoke-RestMethod -Method POST -Uri "http://localhost:8080/api/v1/auth/login" -ContentType "application/json" -Body $body | ConvertTo-Json -Depth 10
```
**Response JSON (actual)**
```json
{
  "success": true,
  "message": "Operation successful",
  "data": {
    "token": "<BOB_TOKEN>",
    "refreshToken": "0d6c6d9d-2af4-4996-b487-7da98293eb47",
    "userId": "ef3128d7-ed28-43e1-8e85-b22e796128c9",
    "email": "<BOB_EMAIL>",
    "role": "VENDOR",
    "fullName": "Bob Vendor"
  },
  "timestamp": "2026-11-28T18:50:17.3195162",
  "status": 200
}
```

### 14. Unapproved vendor creates product

| | |
|---|---|
| **Swagger** | `2. Product Service` → `vendor-product-controller` → **POST** `/api/v1/products/vendor` |
| **Request** | `POST http://localhost:8080/api/v1/products/vendor` |
| **Auth** | VENDOR token (Bob) |
| **Path/query fields** | publish (query) |
| **Expected** | 403 |
| **Actual status** | **403** |

**Request JSON**
```json
{
  "price": 10,
  "name": "Blocked",
  "productType": "DIGITAL"
}
```
**PowerShell**
```powershell
$body = @"
{
  "price": 10,
  "name": "Blocked",
  "productType": "DIGITAL"
}
"@
Invoke-RestMethod -Method POST -Uri "http://localhost:8080/api/v1/products/vendor" -ContentType "application/json" -Body $body -Headers @{ Authorization = "Bearer $BOB_TOKEN" } | ConvertTo-Json -Depth 10
```
**Response JSON (actual)**
```json
{
  "success": false,
  "message": "Access denied: Access denied: Vendor account is currently 'PENDING'. Seller operations require an APPROVED status from marketplace administration.",
  "timestamp": "2026-11-28T18:50:17.3859098",
  "status": 403
}
```

### 15. ADMIN lists pending vendors

| | |
|---|---|
| **Swagger** | `1. Identity Service (Auth & Users)` → `admin-vendor-controller` → **GET** `/api/v1/admin/vendors/{id}` |
| **Request** | `GET http://localhost:8080/api/v1/admin/vendors/pending` |
| **Auth** | ADMIN token (`admin@bytevault.com`) |
| **Path/query fields** | id (path) |
| **Expected** | 200 |
| **Actual status** | **200** |

**Request JSON:** none (no request body)

**PowerShell**
```powershell
Invoke-RestMethod -Method GET -Uri "http://localhost:8080/api/v1/admin/vendors/pending" -Headers @{ Authorization = "Bearer $ADMIN_TOKEN" } | ConvertTo-Json -Depth 10
```
**Response JSON (actual)**
```json
{
  "success": true,
  "message": "Pending vendor applications retrieved",
  "data": [
    {
      "id": "b2361531-ba21-4181-aa74-050b9f646b72",
      "userId": "d04809d0-9836-46f8-acd3-7b0de3c4a39c",
      "email": "verifier_vend_1529719010@bytevault.com",
      "storeName": "Store-d04809d0",
      "storeSlug": "store-d04809d0",
      "storeDescription": null,
      "logoUrl": null,
      "supportEmail": "verifier_vend_1529719010@bytevault.com",
      "businessTaxId": null,
      "payoutInfo": null,
      "status": "PENDING",
      "rejectionReason": null,
      "suspensionReason": null,
      "reviewedBy": null,
      "reviewedAt": null,
      "createdAt": "2026-09-27T21:10:13.656651",
      "updatedAt": "2026-09-27T21:10:13.656651"
    },
    {
      "id": "b86d7e28-263c-4815-a051-07291f527206",
      "userId": "b58aaf2a-6703-48a8-88d2-25691635530b",
      "email": "verifier_vend_1222455347@bytevault.com",
      "storeName": "Store-b58aaf2a",
      "storeSlug": "store-b58aaf2a",
      "storeDescription": null,
      "logoUrl": null,
      "supportEmail": "verifier_vend_1222455347@bytevault.com",
      "businessTaxId": null,
      "payoutInfo": null,
      "status": "PENDING",
      "rejectionReason": null,
      "suspensionReason": null,
      "reviewedBy": null,
      "reviewedAt": null,
      "createdAt": "2026-10-04T02:32:38.382976",
      "updatedAt": "2026-10-04T02:32:38.382976"
    },
    "... 22 more item(s)"
  ],
  "timestamp": "2026-11-28T18:50:17.4201501",
  "status": 200
}
```

### 16. ADMIN approves vendor

| | |
|---|---|
| **Swagger** | `1. Identity Service (Auth & Users)` → `admin-vendor-controller` → **POST** `/api/v1/admin/vendors/{id}/approve` |
| **Request** | `POST http://localhost:8080/api/v1/admin/vendors/<BOB_PROFILE_ID>/approve` |
| **Auth** | ADMIN token (`admin@bytevault.com`) |
| **Path/query fields** | id (path) |
| **Expected** | 200, status APPROVED |
| **Actual status** | **200** |

**Request JSON:** none (no request body)

**PowerShell**
```powershell
Invoke-RestMethod -Method POST -Uri "http://localhost:8080/api/v1/admin/vendors/$BOB_PROFILE_ID/approve" -Headers @{ Authorization = "Bearer $ADMIN_TOKEN" } | ConvertTo-Json -Depth 10
```
**Response JSON (actual)**
```json
{
  "success": true,
  "message": "Vendor approved successfully",
  "data": {
    "id": "<BOB_PROFILE_ID>",
    "userId": "ef3128d7-ed28-43e1-8e85-b22e796128c9",
    "email": "<BOB_EMAIL>",
    "storeName": "Bob Blueprints 185013",
    "storeSlug": "bob-blueprints-185013",
    "storeDescription": "Digital handbooks",
    "logoUrl": null,
    "supportEmail": "<BOB_EMAIL>",
    "businessTaxId": null,
    "payoutInfo": null,
    "status": "APPROVED",
    "rejectionReason": null,
    "suspensionReason": null,
    "reviewedBy": "e066e612-1df9-4fc3-9946-65cb0db99d9a",
    "reviewedAt": "2026-11-28T18:50:17.524891",
    "createdAt": "2026-11-28T18:50:16.767747",
    "updatedAt": "2026-11-28T18:50:16.767747"
  },
  "timestamp": "2026-11-28T18:50:17.5292014",
  "status": 200
}
```

## Part 4 — Category & product CRUD

### 17. ADMIN creates category

| | |
|---|---|
| **Swagger** | `2. Product Service` → `category-controller` → **POST** `/api/v1/categories` |
| **Request** | `POST http://localhost:8080/api/v1/categories` |
| **Auth** | ADMIN token (`admin@bytevault.com`) |
| **Expected** | 201 |
| **Actual status** | **201** |

**Request JSON**
```json
{
  "name": "E-Books 185013",
  "description": "Digital books and guides"
}
```
**PowerShell**
```powershell
$body = @"
{
  "name": "E-Books 185013",
  "description": "Digital books and guides"
}
"@
Invoke-RestMethod -Method POST -Uri "http://localhost:8080/api/v1/categories" -ContentType "application/json" -Body $body -Headers @{ Authorization = "Bearer $ADMIN_TOKEN" } | ConvertTo-Json -Depth 10
```
**Response JSON (actual)**
```json
{
  "success": true,
  "message": "Category created successfully",
  "data": {
    "id": 15,
    "name": "E-Books 185013",
    "description": "Digital books and guides"
  },
  "timestamp": "2026-11-28T18:50:17.5897258",
  "status": 200
}
```

### 18. VENDOR creates + publishes product

| | |
|---|---|
| **Swagger** | `2. Product Service` → `vendor-product-controller` → **POST** `/api/v1/products/vendor` |
| **Request** | `POST http://localhost:8080/api/v1/products/vendor?publish=true` |
| **Auth** | VENDOR token (Bob) |
| **Path/query fields** | publish (query) |
| **Expected** | 201 |
| **Actual status** | **201** |

**Request JSON**
```json
{
  "categoryId": 15,
  "name": "Spring Microservices Handbook 185013",
  "productType": "DIGITAL",
  "description": "PDF guide to Spring Cloud",
  "tags": "spring,microservices",
  "price": 149,
  "currency": "INR"
}
```
**PowerShell**
```powershell
$body = @"
{
  "categoryId": 15,
  "name": "Spring Microservices Handbook 185013",
  "productType": "DIGITAL",
  "description": "PDF guide to Spring Cloud",
  "tags": "spring,microservices",
  "price": 149,
  "currency": "INR"
}
"@
Invoke-RestMethod -Method POST -Uri "http://localhost:8080/api/v1/products/vendor?publish=true" -ContentType "application/json" -Body $body -Headers @{ Authorization = "Bearer $BOB_TOKEN" } | ConvertTo-Json -Depth 10
```
**Response JSON (actual)**
```json
{
  "success": true,
  "message": "Operation successful",
  "data": {
    "id": "<PRODUCT_ID>",
    "vendorId": "ef3128d7-ed28-43e1-8e85-b22e796128c9",
    "name": "Spring Microservices Handbook 185013",
    "description": "PDF guide to Spring Cloud",
    "price": 149,
    "currency": "INR",
    "sku": null,
    "productType": "DIGITAL",
    "status": "PUBLISHED",
    "categoryId": 15,
    "categoryName": "E-Books 185013",
    "tags": "spring,microservices",
    "fileName": "package.zip",
    "fileType": "ZIP",
    "fileSize": 1048576,
    "fileVersion": "1.0.0",
    "physicalSku": null,
    "physicalWeight": null,
    "physicalDimensions": null,
    "weight": null,
    "length": null,
    "width": null,
    "height": null,
    "shippingClass": null,
    "moderationReason": null,
    "moderatedBy": null,
    "moderatedAt": null,
    "createdAt": "2026-11-28T18:50:17.6723882",
    "updatedAt": "2026-11-28T18:50:17.6723882"
  },
  "timestamp": "2026-11-28T18:50:17.6759152",
  "status": 201
}
```

### 19. Create product without price

| | |
|---|---|
| **Swagger** | `2. Product Service` → `vendor-product-controller` → **POST** `/api/v1/products/vendor` |
| **Request** | `POST http://localhost:8080/api/v1/products/vendor` |
| **Auth** | VENDOR token (Bob) |
| **Path/query fields** | publish (query) |
| **Expected** | 400 |
| **Actual status** | **400** |

**Request JSON**
```json
{
  "productType": "DIGITAL",
  "name": "No price"
}
```
**PowerShell**
```powershell
$body = @"
{
  "productType": "DIGITAL",
  "name": "No price"
}
"@
Invoke-RestMethod -Method POST -Uri "http://localhost:8080/api/v1/products/vendor" -ContentType "application/json" -Body $body -Headers @{ Authorization = "Bearer $BOB_TOKEN" } | ConvertTo-Json -Depth 10
```
**Response JSON (actual)**
```json
{
  "success": false,
  "message": "Validation failed",
  "errors": {
    "price": "Product price is required"
  },
  "timestamp": "2026-11-28T18:50:17.7303928",
  "status": 400
}
```

### 20. VENDOR updates product

| | |
|---|---|
| **Swagger** | `2. Product Service` → `vendor-product-controller` → **PUT** `/api/v1/products/vendor/{id}` |
| **Request** | `PUT http://localhost:8080/api/v1/products/vendor/<PRODUCT_ID>` |
| **Auth** | VENDOR token (Bob) |
| **Path/query fields** | id (path) |
| **Expected** | 200 |
| **Actual status** | **200** |

**Request JSON**
```json
{
  "categoryId": 15,
  "name": "Spring Microservices Handbook 185013",
  "productType": "DIGITAL",
  "description": "Updated: 2nd edition",
  "price": 149,
  "currency": "INR"
}
```
**PowerShell**
```powershell
$body = @"
{
  "categoryId": 15,
  "name": "Spring Microservices Handbook 185013",
  "productType": "DIGITAL",
  "description": "Updated: 2nd edition",
  "price": 149,
  "currency": "INR"
}
"@
Invoke-RestMethod -Method PUT -Uri "http://localhost:8080/api/v1/products/vendor/$PRODUCT_ID" -ContentType "application/json" -Body $body -Headers @{ Authorization = "Bearer $BOB_TOKEN" } | ConvertTo-Json -Depth 10
```
**Response JSON (actual)**
```json
{
  "success": true,
  "message": "Operation successful",
  "data": {
    "id": "<PRODUCT_ID>",
    "vendorId": "ef3128d7-ed28-43e1-8e85-b22e796128c9",
    "name": "Spring Microservices Handbook 185013",
    "description": "Updated: 2nd edition",
    "price": 149,
    "currency": "INR",
    "sku": null,
    "productType": "DIGITAL",
    "status": "PUBLISHED",
    "categoryId": 15,
    "categoryName": "E-Books 185013",
    "tags": "spring,microservices",
    "fileName": "package.zip",
    "fileType": "ZIP",
    "fileSize": 1048576,
    "fileVersion": "1.0.0",
    "physicalSku": null,
    "physicalWeight": null,
    "physicalDimensions": null,
    "weight": null,
    "length": null,
    "width": null,
    "height": null,
    "shippingClass": null,
    "moderationReason": null,
    "moderatedBy": null,
    "moderatedAt": null,
    "createdAt": "2026-11-28T18:50:17.672388",
    "updatedAt": "2026-11-28T18:50:17.672388"
  },
  "timestamp": "2026-11-28T18:50:17.7768708",
  "status": 200
}
```

### 21. ADMIN uploads the digital file (multipart, expect 200)

| | |
|---|---|
| **Swagger** | `2. Product Service` → `admin-product-controller` → **POST** `/api/v1/products/{id}/assets` |
| **Request** | `POST http://localhost:8080/api/v1/products/<PRODUCT_ID>/assets` |
| **Auth** | ADMIN token (`admin@bytevault.com`) |
| **Path/query fields** | id (path) |
| **Expected** | 200 |
| **Actual status** | **200** |

**Request body:** `multipart/form-data`, field `file` = any PDF/TXT file (in Swagger, use **Choose File**).

**PowerShell**
```powershell
curl.exe -X POST "http://localhost:8080/api/v1/products/<PRODUCT_ID>/assets" -H "Authorization: Bearer $ADMIN_TOKEN" -F "file=@C:\path\to\handbook.pdf"
```
**Response:** HTTP 200 (file stored; product now has a downloadable asset)

### 22. Public product details, no token

| | |
|---|---|
| **Swagger** | `2. Product Service` → `product-controller` → **GET** `/api/v1/products/{id}` |
| **Request** | `GET http://localhost:8080/api/v1/products/<PRODUCT_ID>` |
| **Auth** | none (public) |
| **Path/query fields** | id (path) |
| **Expected** | 200 |
| **Actual status** | **200** |

**Request JSON:** none (no request body)

**PowerShell**
```powershell
Invoke-RestMethod -Method GET -Uri "http://localhost:8080/api/v1/products/$PRODUCT_ID" | ConvertTo-Json -Depth 10
```
**Response JSON (actual)**
```json
{
  "success": true,
  "message": "Operation successful",
  "data": {
    "id": "<PRODUCT_ID>",
    "vendorId": "ef3128d7-ed28-43e1-8e85-b22e796128c9",
    "name": "Spring Microservices Handbook 185013",
    "description": "Updated: 2nd edition",
    "price": 149,
    "currency": "INR",
    "sku": null,
    "productType": "DIGITAL",
    "status": "PUBLISHED",
    "categoryId": 15,
    "categoryName": "E-Books 185013",
    "tags": "spring,microservices",
    "fileName": "bytevault-demo-185013.txt",
    "fileType": "text/plain",
    "fileSize": 29,
    "fileVersion": "1.0.0",
    "physicalSku": null,
    "physicalWeight": null,
    "physicalDimensions": null,
    "weight": null,
    "length": null,
    "width": null,
    "height": null,
    "shippingClass": null,
    "moderationReason": null,
    "moderatedBy": null,
    "moderatedAt": null,
    "createdAt": "2026-11-28T18:50:17.672388",
    "updatedAt": "2026-11-28T18:50:17.902028"
  },
  "timestamp": "2026-11-28T18:50:17.9405242",
  "status": 200
}
```

### 23. Unknown product

| | |
|---|---|
| **Swagger** | `2. Product Service` → `product-controller` → **GET** `/api/v1/products/{id}` |
| **Request** | `GET http://localhost:8080/api/v1/products/11111111-2222-3333-4444-555555555555` |
| **Auth** | none (public) |
| **Path/query fields** | id (path) |
| **Expected** | 404 |
| **Actual status** | **404** |

**Request JSON:** none (no request body)

**PowerShell**
```powershell
Invoke-RestMethod -Method GET -Uri "http://localhost:8080/api/v1/products/11111111-2222-3333-4444-555555555555" | ConvertTo-Json -Depth 10
```
**Response JSON (actual)**
```json
{
  "success": false,
  "message": "Product not found with ID: 11111111-2222-3333-4444-555555555555",
  "timestamp": "2026-11-28T18:50:17.9914471",
  "status": 404
}
```

## Part 5 — Cart

### 24. Add product to cart

| | |
|---|---|
| **Swagger** | `4. Cart Service` → `cart-controller` → **POST** `/api/v1/cart/items` |
| **Request** | `POST http://localhost:8080/api/v1/cart/items` |
| **Auth** | CUSTOMER token (Alice) |
| **Path/query fields** | — |
| **Expected** | 200 |
| **Actual status** | **200** |

**Request JSON**
```json
{
  "productId": "<PRODUCT_ID>",
  "quantity": 1
}
```
**PowerShell**
```powershell
$body = @"
{
  "productId": "$PRODUCT_ID",
  "quantity": 1
}
"@
Invoke-RestMethod -Method POST -Uri "http://localhost:8080/api/v1/cart/items" -ContentType "application/json" -Body $body -Headers @{ Authorization = "Bearer $ALICE_TOKEN" } | ConvertTo-Json -Depth 10
```
**Response JSON (actual)**
```json
{
  "success": true,
  "message": "Item added to cart",
  "data": {
    "items": [
      {
        "productId": "<PRODUCT_ID>",
        "productName": "Spring Microservices Handbook 185013",
        "unitPrice": 149,
        "quantity": 1,
        "isDigital": true
      }
    ],
    "totalAmount": 149,
    "totalItems": 1
  },
  "timestamp": "2026-11-28T18:50:18.0421534",
  "status": 200
}
```

### 25. Digital qty 2

| | |
|---|---|
| **Swagger** | `4. Cart Service` → `cart-controller` → **PUT** `/api/v1/cart/items/{productId}` |
| **Request** | `PUT http://localhost:8080/api/v1/cart/items/<PRODUCT_ID>?quantity=2` |
| **Auth** | CUSTOMER token (Alice) |
| **Path/query fields** | productId (path), quantity (query) |
| **Expected** | 400 - max 1 |
| **Actual status** | **400** |

**Request JSON:** none (no request body)

**PowerShell**
```powershell
Invoke-RestMethod -Method PUT -Uri "http://localhost:8080/api/v1/cart/items/$PRODUCT_ID?quantity=2" -Headers @{ Authorization = "Bearer $ALICE_TOKEN" } | ConvertTo-Json -Depth 10
```
**Response JSON (actual)**
```json
{
  "success": false,
  "message": "Digital products cannot have a quantity greater than 1.",
  "timestamp": "2026-11-28T18:50:18.1011387",
  "status": 400
}
```

### 26. View cart

| | |
|---|---|
| **Swagger** | `4. Cart Service` → `cart-controller` → **GET** `/api/v1/cart` |
| **Request** | `GET http://localhost:8080/api/v1/cart` |
| **Auth** | CUSTOMER token (Alice) |
| **Path/query fields** | — |
| **Expected** | 200 |
| **Actual status** | **200** |

**Request JSON:** none (no request body)

**PowerShell**
```powershell
Invoke-RestMethod -Method GET -Uri "http://localhost:8080/api/v1/cart" -Headers @{ Authorization = "Bearer $ALICE_TOKEN" } | ConvertTo-Json -Depth 10
```
**Response JSON (actual)**
```json
{
  "success": true,
  "message": "Cart retrieved successfully",
  "data": {
    "items": [
      {
        "productId": "<PRODUCT_ID>",
        "productName": "Spring Microservices Handbook 185013",
        "unitPrice": 149,
        "quantity": 1,
        "isDigital": true
      }
    ],
    "totalAmount": 149,
    "totalItems": 1
  },
  "timestamp": "2026-11-28T18:50:18.1289256",
  "status": 200
}
```

## Part 6 — Order

### 27. Create order

| | |
|---|---|
| **Swagger** | `3. Order Service` → `order-controller` → **POST** `/api/v1/orders` |
| **Request** | `POST http://localhost:8080/api/v1/orders` |
| **Auth** | CUSTOMER token (Alice) |
| **Path/query fields** | — |
| **Expected** | 200, PENDING, server-side price |
| **Actual status** | **200** |

**Request JSON**
```json
{
  "customerName": "Alice Customer",
  "customerEmail": "<ALICE_EMAIL>",
  "items": [
    {
      "productId": "<PRODUCT_ID>",
      "quantity": 1
    }
  ]
}
```
**PowerShell**
```powershell
$body = @"
{
  "customerName": "Alice Customer",
  "customerEmail": "$ALICE_EMAIL",
  "items": [
    {
      "productId": "$PRODUCT_ID",
      "quantity": 1
    }
  ]
}
"@
Invoke-RestMethod -Method POST -Uri "http://localhost:8080/api/v1/orders" -ContentType "application/json" -Body $body -Headers @{ Authorization = "Bearer $ALICE_TOKEN" } | ConvertTo-Json -Depth 10
```
**Response JSON (actual)**
```json
{
  "success": true,
  "message": "Order created successfully",
  "data": {
    "id": "<ORDER_ID>",
    "orderNumber": "ORD-1795872018189-340B",
    "userId": "<ALICE_USER_ID>",
    "status": "PENDING",
    "orderType": "DIGITAL",
    "totalAmount": 149,
    "customerEmail": "<ALICE_EMAIL>",
    "customerName": "Alice Customer",
    "shippingAddress": null,
    "createdAt": "2026-11-28T18:50:18.2008778",
    "items": [
      {
        "id": "33650b3a-2ba9-4ecd-9bdb-760b48284b4c",
        "productId": "<PRODUCT_ID>",
        "vendorId": "ef3128d7-ed28-43e1-8e85-b22e796128c9",
        "productName": "Spring Microservices Handbook 185013",
        "sku": null,
        "productType": "DIGITAL",
        "unitPrice": 149,
        "quantity": 1,
        "isDigital": true,
        "subtotal": 149
      }
    ]
  },
  "timestamp": "2026-11-28T18:50:18.2008778",
  "status": 200
}
```

### 28. Another user reads this order

| | |
|---|---|
| **Swagger** | `3. Order Service` → `order-controller` → **GET** `/api/v1/orders/{id}` |
| **Request** | `GET http://localhost:8080/api/v1/orders/<ORDER_ID>` |
| **Auth** | VENDOR token (Bob) |
| **Path/query fields** | id (path) |
| **Expected** | 403 |
| **Actual status** | **403** |

**Request JSON:** none (no request body)

**PowerShell**
```powershell
Invoke-RestMethod -Method GET -Uri "http://localhost:8080/api/v1/orders/$ORDER_ID" -Headers @{ Authorization = "Bearer $BOB_TOKEN" } | ConvertTo-Json -Depth 10
```
**Response JSON (actual)**
```json
{
  "success": false,
  "message": "Access denied: Access Denied",
  "timestamp": "2026-11-28T18:50:18.2758031",
  "status": 403
}
```

## Part 7 — Payment (Razorpay sandbox)

### 29. Create Razorpay (sandbox) order

| | |
|---|---|
| **Swagger** | `5. Payment Service` → `payment-controller` → **POST** `/api/v1/payments/create-order` |
| **Request** | `POST http://localhost:8080/api/v1/payments/create-order` |
| **Auth** | CUSTOMER token (Alice) |
| **Path/query fields** | — |
| **Expected** | 200 |
| **Actual status** | **200** |

**Request JSON**
```json
{
  "amount": 149,
  "currency": "INR",
  "receipt": "<ORDER_ID>"
}
```
**PowerShell**
```powershell
$body = @"
{
  "amount": 149,
  "currency": "INR",
  "receipt": "$ORDER_ID"
}
"@
Invoke-RestMethod -Method POST -Uri "http://localhost:8080/api/v1/payments/create-order" -ContentType "application/json" -Body $body -Headers @{ Authorization = "Bearer $ALICE_TOKEN" } | ConvertTo-Json -Depth 10
```
**Response JSON (actual)**
```json
{
  "success": true,
  "message": "Operation successful",
  "data": {
    "orderId": "<RAZORPAY_ORDER_ID>",
    "amount": 14900,
    "currency": "INR",
    "key": "dummy"
  },
  "timestamp": "2026-11-28T18:50:18.3034749",
  "status": 200
}
```

### 30. Verify payment

| | |
|---|---|
| **Swagger** | `5. Payment Service` → `payment-controller` → **POST** `/api/v1/payments/verify` |
| **Request** | `POST http://localhost:8080/api/v1/payments/verify` |
| **Auth** | CUSTOMER token (Alice) |
| **Path/query fields** | — |
| **Expected** | 200 SUCCESS |
| **Actual status** | **200** |

**Request JSON**
```json
{
  "amount": 149,
  "razorpaySignature": "sandbox",
  "razorpayOrderId": "<RAZORPAY_ORDER_ID>",
  "razorpayPaymentId": "pay_demo_185013",
  "dbOrderId": "<ORDER_ID>"
}
```
**PowerShell**
```powershell
$body = @"
{
  "amount": 149,
  "razorpaySignature": "sandbox",
  "razorpayOrderId": "$RAZORPAY_ORDER_ID",
  "razorpayPaymentId": "pay_demo_185013",
  "dbOrderId": "$ORDER_ID"
}
"@
Invoke-RestMethod -Method POST -Uri "http://localhost:8080/api/v1/payments/verify" -ContentType "application/json" -Body $body -Headers @{ Authorization = "Bearer $ALICE_TOKEN" } | ConvertTo-Json -Depth 10
```
**Response JSON (actual)**
```json
{
  "success": true,
  "message": "Operation successful",
  "data": {
    "message": "Payment verified successfully.",
    "syncStatus": "SYNCED",
    "status": "SUCCESS"
  },
  "timestamp": "2026-11-28T18:50:18.4219935",
  "status": 200
}
```

### 31. Order is now PAID

| | |
|---|---|
| **Swagger** | `3. Order Service` → `order-controller` → **GET** `/api/v1/orders/{id}` |
| **Request** | `GET http://localhost:8080/api/v1/orders/<ORDER_ID>` |
| **Auth** | CUSTOMER token (Alice) |
| **Path/query fields** | id (path) |
| **Expected** | 200 |
| **Actual status** | **200** |

**Request JSON:** none (no request body)

**PowerShell**
```powershell
Invoke-RestMethod -Method GET -Uri "http://localhost:8080/api/v1/orders/$ORDER_ID" -Headers @{ Authorization = "Bearer $ALICE_TOKEN" } | ConvertTo-Json -Depth 10
```
**Response JSON (actual)**
```json
{
  "success": true,
  "message": "Order retrieved successfully",
  "data": {
    "id": "<ORDER_ID>",
    "orderNumber": "ORD-1795872018189-340B",
    "userId": "<ALICE_USER_ID>",
    "status": "PAID",
    "orderType": "DIGITAL",
    "totalAmount": 149,
    "customerEmail": "<ALICE_EMAIL>",
    "customerName": "Alice Customer",
    "shippingAddress": null,
    "createdAt": "2026-11-28T18:50:18.200878",
    "items": [
      {
        "id": "33650b3a-2ba9-4ecd-9bdb-760b48284b4c",
        "productId": "<PRODUCT_ID>",
        "vendorId": "ef3128d7-ed28-43e1-8e85-b22e796128c9",
        "productName": "Spring Microservices Handbook 185013",
        "sku": null,
        "productType": "DIGITAL",
        "unitPrice": 149,
        "quantity": 1,
        "isDigital": true,
        "subtotal": 149
      }
    ]
  },
  "timestamp": "2026-11-28T18:50:20.4902072",
  "status": 200
}
```

## Part 8 — Fulfillment & secure download

### 32. My entitlements (ACTIVE, created by outbox event)

| | |
|---|---|
| **Swagger** | `6. Fulfillment Service` → `fulfillment-controller` → **GET** `/api/v1/entitlements` |
| **Request** | `GET http://localhost:8080/api/v1/entitlements` |
| **Auth** | CUSTOMER token (Alice) |
| **Path/query fields** | — |
| **Expected** | 200 |
| **Actual status** | **200** |

**Request JSON:** none (no request body)

**PowerShell**
```powershell
Invoke-RestMethod -Method GET -Uri "http://localhost:8080/api/v1/entitlements" -Headers @{ Authorization = "Bearer $ALICE_TOKEN" } | ConvertTo-Json -Depth 10
```
**Response JSON (actual)**
```json
{
  "success": true,
  "message": "Entitlements retrieved",
  "data": [
    {
      "id": "95996024-ad9f-4ac7-ab17-b4dc7d05969c",
      "userId": "<ALICE_USER_ID>",
      "productId": "<PRODUCT_ID>",
      "orderId": "<ORDER_ID>",
      "title": "Spring Microservices Handbook 185013",
      "productName": "Spring Microservices Handbook 185013",
      "fileName": "bytevault-demo-185013.txt",
      "fileSize": "14.2 MB",
      "version": "1.0.0",
      "format": "ZIP",
      "licenseKey": "BV-1897-6436",
      "status": "ACTIVE",
      "grantedAt": "2026-11-28T18:50:18.393813",
      "purchaseDate": "November 2026",
      "downloadCount": 0,
      "expiresAt": "2027-11-28T18:50:18.393813",
      "downloadUrl": null
    }
  ],
  "timestamp": "2026-11-28T18:50:23.635038",
  "status": 200
}
```

### 33. Get signed download URL

| | |
|---|---|
| **Swagger** | `6. Fulfillment Service` → `fulfillment-controller` → **GET** `/api/v1/downloads/{productId}` |
| **Request** | `GET http://localhost:8080/api/v1/downloads/<PRODUCT_ID>` |
| **Auth** | CUSTOMER token (Alice) |
| **Path/query fields** | productId (path) |
| **Expected** | 200 |
| **Actual status** | **200** |

**Request JSON:** none (no request body)

**PowerShell**
```powershell
Invoke-RestMethod -Method GET -Uri "http://localhost:8080/api/v1/downloads/$PRODUCT_ID" -Headers @{ Authorization = "Bearer $ALICE_TOKEN" } | ConvertTo-Json -Depth 10
```
**Response JSON (actual)**
```json
{
  "success": true,
  "message": "Secure presigned download URL generated",
  "data": {
    "downloadUrl": "http://localhost:8080/api/v1/products/assets/download?key=assets/<PRODUCT_ID>/bytevault-demo-185013.txt&expires=1795872923699&signature=570f6bf97cd048d1952ba0c41a043036f94ffafd2fdd0cb8f71baf2ca5bf9a31"
  },
  "timestamp": "2026-11-28T18:50:23.7071459",
  "status": 200
}
```

### 34. Download the file with the signed URL

| | |
|---|---|
| **Swagger** | `2. Product Service` → `product-controller` → **GET** `/api/v1/products/assets/download` |
| **Request** | `GET http://localhost:8080/api/v1/products/assets/download?key=assets/<PRODUCT_ID>/bytevault-demo-185013.txt&expires=1795872923699&signature=570f6bf97cd048d1952ba0c41a043036f94ffafd2fdd0cb8f71baf2ca5bf9a31` |
| **Auth** | none (public) |
| **Path/query fields** | key (query), expires (query), signature (query), token (query) |
| **Expected** | 200 |
| **Actual status** | **200** |

**Request JSON:** none (no request body)

**Response JSON (actual)**
```json
<file bytes: ByteVault demo asset>
```

### 35. Non-buyer asks for download

| | |
|---|---|
| **Swagger** | `6. Fulfillment Service` → `fulfillment-controller` → **GET** `/api/v1/downloads/{productId}` |
| **Request** | `GET http://localhost:8080/api/v1/downloads/<PRODUCT_ID>` |
| **Auth** | VENDOR token (Bob) |
| **Path/query fields** | productId (path) |
| **Expected** | 403 |
| **Actual status** | **403** |

**Request JSON:** none (no request body)

**PowerShell**
```powershell
Invoke-RestMethod -Method GET -Uri "http://localhost:8080/api/v1/downloads/$PRODUCT_ID" -Headers @{ Authorization = "Bearer $BOB_TOKEN" } | ConvertTo-Json -Depth 10
```
**Response JSON (actual)**
```json
{
  "success": false,
  "message": "Access denied: Access Denied",
  "timestamp": "2026-11-28T18:50:23.8724808",
  "status": 403
}
```

## Part 9 — Vendor earnings, admin, refund & logout

### 36. VENDOR earnings (90% of sale)

| | |
|---|---|
| **Swagger** | `5. Payment Service` → `payment-controller` → **GET** `/api/v1/payments/vendor/earnings` |
| **Request** | `GET http://localhost:8080/api/v1/payments/vendor/earnings` |
| **Auth** | VENDOR token (Bob) |
| **Path/query fields** | vendorId (query) |
| **Expected** | 200 |
| **Actual status** | **200** |

**Request JSON:** none (no request body)

**PowerShell**
```powershell
Invoke-RestMethod -Method GET -Uri "http://localhost:8080/api/v1/payments/vendor/earnings" -Headers @{ Authorization = "Bearer $BOB_TOKEN" } | ConvertTo-Json -Depth 10
```
**Response JSON (actual)**
```json
{
  "success": true,
  "message": "Operation successful",
  "data": {
    "vendorId": "ef3128d7-ed28-43e1-8e85-b22e796128c9",
    "grossEarnings": 149,
    "platformFees": 14.9,
    "netEarnings": 134.1,
    "availableBalance": 134.1,
    "pendingSettlement": 0,
    "totalOrdersCount": 1,
    "ledgerEntries": [
      {
        "id": "79e08eca-8367-4483-b458-0b7f88cc8584",
        "orderId": "<ORDER_ID>",
        "grossAmount": 149,
        "platformFee": 14.9,
        "netAmount": 134.1,
        "refundedAmount": 0,
        "status": "AVAILABLE",
        "createdAt": "2026-11-28T18:50:18.417965"
      }
    ]
  },
  "timestamp": "2026-11-28T18:50:23.8986025",
  "status": 200
}
```

### 37. VENDOR sales

| | |
|---|---|
| **Swagger** | `3. Order Service` → `order-controller` → **GET** `/api/v1/orders/vendor/my-sales` |
| **Request** | `GET http://localhost:8080/api/v1/orders/vendor/my-sales` |
| **Auth** | VENDOR token (Bob) |
| **Path/query fields** | — |
| **Expected** | 200 |
| **Actual status** | **200** |

**Request JSON:** none (no request body)

**PowerShell**
```powershell
Invoke-RestMethod -Method GET -Uri "http://localhost:8080/api/v1/orders/vendor/my-sales" -Headers @{ Authorization = "Bearer $BOB_TOKEN" } | ConvertTo-Json -Depth 10
```
**Response JSON (actual)**
```json
{
  "success": true,
  "message": "Vendor sales retrieved successfully",
  "data": [
    {
      "orderItemId": "33650b3a-2ba9-4ecd-9bdb-760b48284b4c",
      "orderId": "<ORDER_ID>",
      "orderNumber": "ORD-1795872018189-340B",
      "productId": "<PRODUCT_ID>",
      "productName": "Spring Microservices Handbook 185013",
      "sku": null,
      "productType": "DIGITAL",
      "unitPrice": 149,
      "quantity": 1,
      "subtotal": 149,
      "orderStatus": "PAID",
      "customerEmail": "<ALICE_EMAIL>",
      "customerName": "Alice Customer",
      "createdAt": "2026-11-28T18:50:18.200878"
    }
  ],
  "timestamp": "2026-11-28T18:50:23.9549927",
  "status": 200
}
```

### 38. ADMIN: all orders

| | |
|---|---|
| **Swagger** | `3. Order Service` → `order-controller` → **GET** `/api/v1/orders/{id}` |
| **Request** | `GET http://localhost:8080/api/v1/orders/admin` |
| **Auth** | ADMIN token (`admin@bytevault.com`) |
| **Path/query fields** | id (path) |
| **Expected** | 200 |
| **Actual status** | **200** |

**Request JSON:** none (no request body)

**PowerShell**
```powershell
Invoke-RestMethod -Method GET -Uri "http://localhost:8080/api/v1/orders/admin" -Headers @{ Authorization = "Bearer $ADMIN_TOKEN" } | ConvertTo-Json -Depth 10
```
**Response JSON (actual)**
```json
{
  "success": true,
  "message": "All orders retrieved for admin",
  "data": [
    {
      "id": "adb68670-8cca-4aaf-8585-014da8441476",
      "orderNumber": "ORD-1789822534625-509A",
      "userId": "5f2ad5f2-5b83-4859-956a-44f7711828da",
      "status": "PAID",
      "orderType": "DIGITAL",
      "totalAmount": 49.99,
      "customerEmail": "customer@bytevault.com",
      "customerName": "Customer One",
      "shippingAddress": null,
      "createdAt": "2026-09-19T18:25:34.908305",
      "items": [
        {
          "id": "551a52ee-17c6-4840-8106-7fc6f483f3d2",
          "productId": "b5e0d26e-999b-4618-ae63-1b5026f722e7",
          "vendorId": "e70214af-5983-49f4-bf50-25d19c0376a0",
          "productName": "Cloud Native Architecture Guide 2026",
          "sku": null,
          "productType": "DIGITAL",
          "unitPrice": 49.99,
          "quantity": 1,
          "isDigital": true,
          "subtotal": 49.99
        }
      ]
    },
    {
      "id": "32983474-b64e-44ef-9d89-82d429158f8a",
      "orderNumber": "ORD-1789899499407-B7F6",
      "userId": "08a91a46-6738-4c42-9a38-7f447888a0ea",
      "status": "PAID",
      "orderType": "DIGITAL",
      "totalAmount": 49.99,
      "customerEmail": "reviewer_1789899497596@bytevault.com",
      "customerName": "Customer",
      "shippingAddress": "Digital Delivery - Instant Cloud Access",
      "createdAt": "2026-09-20T15:48:19.421984",
      "items": [
        {
          "id": "a6bec6f9-0f82-40c5-a522-621c83d1beac",
          "productId": "b1f29634-33ee-4d30-b212-7a03d58c61f9",
          "vendorId": "6af73f1f-4367-4873-9414-df5f5a02a236",
          "productName": "Spring Cloud Microservices Blueprint v1789899497596",
          "sku": null,
          "productType": "DIGITAL",
          "unitPrice": 49.99,
          "quantity": 1,
          "isDigital": true,
          "subtotal": 49.99
        }
      ]
    },
    "... 79 more item(s)"
  ],
  "timestamp": "2026-11-28T18:50:24.0704118",
  "status": 200
}
```

### 39. CUSTOMER tries refund

| | |
|---|---|
| **Swagger** | `5. Payment Service` → `payment-controller` → **POST** `/api/v1/payments/refund` |
| **Request** | `POST http://localhost:8080/api/v1/payments/refund` |
| **Auth** | CUSTOMER token (Alice) |
| **Path/query fields** | — |
| **Expected** | 403 |
| **Actual status** | **403** |

**Request JSON**
```json
{
  "orderId": "<ORDER_ID>",
  "amount": 149,
  "reason": "Demo refund"
}
```
**PowerShell**
```powershell
$body = @"
{
  "orderId": "$ORDER_ID",
  "amount": 149,
  "reason": "Demo refund"
}
"@
Invoke-RestMethod -Method POST -Uri "http://localhost:8080/api/v1/payments/refund" -ContentType "application/json" -Body $body -Headers @{ Authorization = "Bearer $ALICE_TOKEN" } | ConvertTo-Json -Depth 10
```
**Response JSON (actual)**
```json
{
  "success": false,
  "message": "Access denied: Access Denied",
  "timestamp": "2026-11-28T18:50:24.3202547",
  "status": 403
}
```

### 40. ADMIN full refund

| | |
|---|---|
| **Swagger** | `5. Payment Service` → `payment-controller` → **POST** `/api/v1/payments/refund` |
| **Request** | `POST http://localhost:8080/api/v1/payments/refund` |
| **Auth** | ADMIN token (`admin@bytevault.com`) |
| **Path/query fields** | — |
| **Expected** | 200 |
| **Actual status** | **200** |

**Request JSON**
```json
{
  "orderId": "<ORDER_ID>",
  "idempotencyKey": "refund-185013",
  "amount": 149,
  "reason": "Demo refund"
}
```
**PowerShell**
```powershell
$body = @"
{
  "orderId": "$ORDER_ID",
  "idempotencyKey": "refund-185013",
  "amount": 149,
  "reason": "Demo refund"
}
"@
Invoke-RestMethod -Method POST -Uri "http://localhost:8080/api/v1/payments/refund" -ContentType "application/json" -Body $body -Headers @{ Authorization = "Bearer $ADMIN_TOKEN" } | ConvertTo-Json -Depth 10
```
**Response JSON (actual)**
```json
{
  "success": true,
  "message": "Operation successful",
  "data": {
    "refundId": "435d6970-2f4b-4f0f-be3a-e85a523dd85f",
    "orderId": "<ORDER_ID>",
    "paymentId": null,
    "amount": 149,
    "reason": "Demo refund",
    "status": "SUCCESS",
    "idempotencyKey": "refund-185013",
    "createdAt": "2026-11-28T18:50:24.3515617"
  },
  "timestamp": "2026-11-28T18:50:24.3863428",
  "status": 200
}
```

### 41. Download after refund

| | |
|---|---|
| **Swagger** | `6. Fulfillment Service` → `fulfillment-controller` → **GET** `/api/v1/downloads/{productId}` |
| **Request** | `GET http://localhost:8080/api/v1/downloads/<PRODUCT_ID>` |
| **Auth** | CUSTOMER token (Alice) |
| **Path/query fields** | productId (path) |
| **Expected** | 403 - access revoked |
| **Actual status** | **403** |

**Request JSON:** none (no request body)

**PowerShell**
```powershell
Invoke-RestMethod -Method GET -Uri "http://localhost:8080/api/v1/downloads/$PRODUCT_ID" -Headers @{ Authorization = "Bearer $ALICE_TOKEN" } | ConvertTo-Json -Depth 10
```
**Response JSON (actual)**
```json
{
  "success": false,
  "message": "Access denied: This entitlement has been revoked (order refunded or cancelled).",
  "timestamp": "2026-11-28T18:50:27.4510732",
  "status": 403
}
```

### 42. Logout (revokes the refresh token, expect 200)

| | |
|---|---|
| **Swagger** | `1. Identity Service (Auth & Users)` → `auth-controller` → **POST** `/api/v1/auth/logout` |
| **Request** | `POST http://localhost:8080/api/v1/auth/logout` |
| **Auth** | CUSTOMER token (Alice) |
| **Path/query fields** | refresh_token (cookie) |
| **Expected** | 200 |
| **Actual status** | **200** |

**Request JSON**
```json
{
  "refreshToken": "<ALICE_REFRESH_TOKEN>"
}
```
**PowerShell**
```powershell
$body = @"
{
  "refreshToken": "$ALICE_REFRESH_TOKEN"
}
"@
Invoke-RestMethod -Method POST -Uri "http://localhost:8080/api/v1/auth/logout" -ContentType "application/json" -Body $body -Headers @{ Authorization = "Bearer $ALICE_TOKEN" } | ConvertTo-Json -Depth 10
```
**Response JSON (actual)**
```json
{
  "success": true,
  "message": "Logged out successfully",
  "timestamp": "2026-11-28T18:50:27.4829395",
  "status": 200
}
```

---

## Show the data in PostgreSQL (pgAdmin or `psql -U postgres -h localhost -d <db>`)

**identity_db**
```sql
select username, role from auth_credentials order by created_at desc limit 5;
```
**product_db**
```sql
select name, status, price from products order by created_at desc limit 5;
```
**order_db**: one order with many items
```sql
select o.order_number, o.status, o.total_amount, count(i.id) items from orders o join order_items i on i.order_id = o.id group by o.id order by o.created_at desc limit 5;
```
**order_db**: transactional outbox
```sql
select event_type, status, retry_count from outbox_events order by created_at desc limit 5;
```
**payment_db**: 90/10 vendor ledger
```sql
select gross_amount, platform_fee, net_amount, refunded_amount, status from vendor_ledger order by created_at desc limit 5;
```
**fulfillment_db**
```sql
select status, count(*) from entitlements group by status;
```
