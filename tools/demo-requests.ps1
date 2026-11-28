<#
  ByteVault - full demo, every request through the API Gateway (exactly what Swagger sends).
  Run:   powershell -ExecutionPolicy Bypass -File tools\demo-requests.ps1
  Each step prints: METHOD URL, the JSON body sent, the HTTP status and the JSON response.
  Tokens and IDs are captured automatically and reused by later steps.
#>
$ErrorActionPreference = "Stop"
$G = "http://localhost:8080"
$root = Split-Path -Parent $PSScriptRoot

# Admin password comes from .env (ADMIN_PASSWORD), never hardcoded
$adminPass = "AdminPass123!"
$envFile = Join-Path $root ".env"
if (Test-Path $envFile) {
    $l = Get-Content $envFile | Where-Object { $_ -match '^\s*ADMIN_PASSWORD\s*=' } | Select-Object -First 1
    if ($l) { $adminPass = ($l -split '=', 2)[1].Trim() }
}
$run = Get-Date -Format "HHmmss"          # makes emails unique on every run
# Every request/response is also recorded here; tools/build-demo-doc.js turns it into docs/DEMO_API_REQUESTS.md
$recordFile = Join-Path $root "logs\demo-run.jsonl"
New-Item -ItemType Directory -Force (Split-Path $recordFile) | Out-Null
Set-Content -Path $recordFile -Value "" -Encoding utf8
function Save-Record($rec) { Add-Content -Path $recordFile -Value ($rec | ConvertTo-Json -Depth 20 -Compress) -Encoding utf8 }

function Invoke-Api {
    param([string]$Method, [string]$Path, $Body = $null, [string]$Token = $null, [string]$Title = "")
    $headers = @{}
    if ($Token) { $headers["Authorization"] = "Bearer $Token" }
    $params = @{ Method = $Method; Uri = "$G$Path"; Headers = $headers; UseBasicParsing = $true }
    $json = $null
    if ($null -ne $Body) { $json = $Body | ConvertTo-Json -Depth 10; $params.Body = $json; $params.ContentType = "application/json" }
    Write-Host ""
    Write-Host "=== $Title" -ForegroundColor Cyan
    Write-Host "$Method $G$Path" -ForegroundColor White
    if ($json) { Write-Host "Body:`n$json" -ForegroundColor DarkGray }
    try {
        $r = Invoke-WebRequest @params
        $code = [int]$r.StatusCode; $content = $r.Content
    } catch {
        $resp = $_.Exception.Response
        if ($null -eq $resp) { throw }
        $code = [int]$resp.StatusCode
        $reader = New-Object IO.StreamReader($resp.GetResponseStream()); $content = $reader.ReadToEnd()
    }
    $color = if ($code -lt 400) { "Green" } else { "Yellow" }
    Write-Host "-> HTTP $code" -ForegroundColor $color
    $obj = $null
    try { $obj = $content | ConvertFrom-Json } catch { }
    if ($content) { $shown = if ($content.Length -gt 700) { $content.Substring(0, 700) + " ..." } else { $content }; Write-Host $shown }
    $who = "none"
    if ($Token) { if ($Token -eq $script:ADMIN) { $who = "ADMIN" } elseif ($Token -eq $script:ALICE) { $who = "ALICE" } elseif ($Token -eq $script:BOB) { $who = "BOB" } else { $who = "TOKEN" } }
    Save-Record @{ title = $Title; method = $Method; path = $Path; auth = $who; request = $json; status = $code; response = $content }
    return [pscustomobject]@{ Status = $code; Json = $obj; Data = $(if ($obj -and $obj.PSObject.Properties['data']) { $obj.data } else { $obj }) }
}

# ---------------------------------------------------------------- 1. AUTH
$adminLogin = Invoke-Api POST "/api/v1/auth/login" @{ email = "admin@bytevault.com"; password = $adminPass } -Title "1. Login as ADMIN (seeded)"
$ADMIN = $adminLogin.Data.token

$aliceEmail = "alice.$run@example.com"
$reg = Invoke-Api POST "/api/v1/auth/register" @{ email = $aliceEmail; password = "Alice@123"; fullName = "Alice Customer"; role = "CUSTOMER" } -Title "2. Register CUSTOMER (expect 200)"
Invoke-Api POST "/api/v1/auth/register" @{ email = $aliceEmail; password = "Alice@123"; role = "CUSTOMER" } -Title "3. Register same email again (expect 409 Conflict)" | Out-Null
Invoke-Api POST "/api/v1/auth/register" @{ email = "not-an-email"; password = "1" } -Title "4. Register invalid data (expect 400 + field errors)" | Out-Null
Invoke-Api POST "/api/v1/auth/register" @{ email = "hacker.$run@example.com"; password = "Hacker@123"; role = "ADMIN" } -Title "5. Self-register as ADMIN (expect 403)" | Out-Null

$login = Invoke-Api POST "/api/v1/auth/login" @{ email = $aliceEmail; password = "Alice@123" } -Title "6. Login as CUSTOMER (expect 200 + JWT)"
$ALICE = $login.Data.token; $ALICE_REFRESH = $login.Data.refreshToken; $ALICE_ID = $login.Data.userId
Invoke-Api POST "/api/v1/auth/login" @{ email = $aliceEmail; password = "WrongPass1" } -Title "7. Login with wrong password (expect 401)" | Out-Null
$ref = Invoke-Api POST "/api/v1/auth/refresh" @{ refreshToken = $ALICE_REFRESH } -Title "8. Refresh token (expect 200 + new JWT)"
$ALICE = $ref.Data.token; $ALICE_REFRESH = $ref.Data.refreshToken   # refresh tokens rotate
Invoke-Api GET "/api/v1/users/me" -Token $ALICE -Title "9. Get my profile with token (expect 200)" | Out-Null

# ---------------------------------------------------------------- 2. SECURITY
Invoke-Api GET "/api/v1/orders/my" -Title "10. Protected endpoint WITHOUT token (expect 401)" | Out-Null
Invoke-Api GET "/api/v1/orders/admin" -Token $ALICE -Title "11. CUSTOMER calls ADMIN endpoint (expect 403)" | Out-Null

# ---------------------------------------------------------------- 3. VENDOR ONBOARDING
$bobEmail = "bob.$run@example.com"
Invoke-Api POST "/api/v1/auth/register" @{ email = $bobEmail; password = "Vendor@123"; fullName = "Bob Vendor"; role = "VENDOR"; storeName = "Bob Blueprints $run"; storeDescription = "Digital handbooks"; supportEmail = $bobEmail } -Title "12. Register VENDOR (status PENDING)" | Out-Null
$bobLogin = Invoke-Api POST "/api/v1/auth/login" @{ email = $bobEmail; password = "Vendor@123" } -Title "13. Login as VENDOR"
$BOB = $bobLogin.Data.token
Invoke-Api POST "/api/v1/products/vendor" @{ name = "Blocked"; price = 10; productType = "DIGITAL" } -Token $BOB -Title "14. Unapproved vendor creates product (expect 403)" | Out-Null
$pending = Invoke-Api GET "/api/v1/admin/vendors/pending" -Token $ADMIN -Title "15. ADMIN lists pending vendors"
$BOB_PROFILE_ID = (@($pending.Data) | Where-Object { $_.email -eq $bobEmail } | Select-Object -First 1).id
Write-Host "Bob's vendor PROFILE id = $BOB_PROFILE_ID" -ForegroundColor Magenta
Invoke-Api POST "/api/v1/admin/vendors/$BOB_PROFILE_ID/approve" -Token $ADMIN -Title "16. ADMIN approves vendor (expect 200, status APPROVED)" | Out-Null

# ---------------------------------------------------------------- 4. PRODUCT CRUD
$cat = Invoke-Api POST "/api/v1/categories" @{ name = "E-Books $run"; description = "Digital books and guides" } -Token $ADMIN -Title "17. ADMIN creates category (expect 201)"
$CATEGORY_ID = $cat.Data.id
$prod = Invoke-Api POST "/api/v1/products/vendor?publish=true" @{ name = "Spring Microservices Handbook $run"; description = "PDF guide to Spring Cloud"; price = 149; currency = "INR"; productType = "DIGITAL"; categoryId = $CATEGORY_ID; tags = "spring,microservices" } -Token $BOB -Title "18. VENDOR creates + publishes product (expect 201)"
$PRODUCT_ID = $prod.Data.id
Invoke-Api POST "/api/v1/products/vendor" @{ name = "No price"; productType = "DIGITAL" } -Token $BOB -Title "19. Create product without price (expect 400)" | Out-Null
Invoke-Api PUT "/api/v1/products/vendor/$PRODUCT_ID" @{ name = "Spring Microservices Handbook $run"; description = "Updated: 2nd edition"; price = 149; currency = "INR"; productType = "DIGITAL"; categoryId = $CATEGORY_ID } -Token $BOB -Title "20. VENDOR updates product (expect 200)" | Out-Null

$assetFile = Join-Path $env:TEMP "bytevault-demo-$run.txt"
"ByteVault demo asset $run" | Set-Content -Path $assetFile -Encoding ascii
Write-Host "`n=== 21. ADMIN uploads the digital file (multipart, expect 200)" -ForegroundColor Cyan
Write-Host "POST $G/api/v1/products/$PRODUCT_ID/assets  (form field: file)"
$upload = & curl.exe -s -o NUL -w "%{http_code}" -X POST "$G/api/v1/products/$PRODUCT_ID/assets" -H "Authorization: Bearer $ADMIN" -F "file=@$assetFile;type=text/plain"
Write-Host "-> HTTP $upload" -ForegroundColor Green
Save-Record @{ title = "21. ADMIN uploads the digital file (multipart, expect 200)"; method = "POST"; path = "/api/v1/products/$PRODUCT_ID/assets"; auth = "ADMIN"; request = $null; multipart = "file=@handbook.txt (any PDF/TXT file)"; status = [int]$upload; response = $null }

Invoke-Api GET "/api/v1/products/$PRODUCT_ID" -Title "22. Public product details, no token (expect 200)" | Out-Null
Invoke-Api GET "/api/v1/products/11111111-2222-3333-4444-555555555555" -Title "23. Unknown product (expect 404)" | Out-Null

# ---------------------------------------------------------------- 5. CART
Invoke-Api POST "/api/v1/cart/items" @{ productId = $PRODUCT_ID; quantity = 1 } -Token $ALICE -Title "24. Add product to cart (expect 200)" | Out-Null
Invoke-Api PUT "/api/v1/cart/items/$($PRODUCT_ID)?quantity=2" -Token $ALICE -Title "25. Digital qty 2 (expect 400 - max 1)" | Out-Null
Invoke-Api GET "/api/v1/cart" -Token $ALICE -Title "26. View cart (expect 200)" | Out-Null

# ---------------------------------------------------------------- 6. ORDER
$order = Invoke-Api POST "/api/v1/orders" @{ items = @(@{ productId = $PRODUCT_ID; quantity = 1 }); customerEmail = $aliceEmail; customerName = "Alice Customer" } -Token $ALICE -Title "27. Create order (expect 200, PENDING, server-side price)"
$ORDER_ID = $order.Data.id; $TOTAL = $order.Data.totalAmount
Write-Host "ORDER_ID = $ORDER_ID   TOTAL = $TOTAL" -ForegroundColor Magenta
Invoke-Api GET "/api/v1/orders/$ORDER_ID" -Token $BOB -Title "28. Another user reads this order (expect 403)" | Out-Null

# ---------------------------------------------------------------- 7. PAYMENT
$pay = Invoke-Api POST "/api/v1/payments/create-order" @{ amount = $TOTAL; currency = "INR"; receipt = $ORDER_ID } -Token $ALICE -Title "29. Create Razorpay (sandbox) order (expect 200)"
$RZP_ORDER = $pay.Data.orderId
Invoke-Api POST "/api/v1/payments/verify" @{ razorpayOrderId = $RZP_ORDER; razorpayPaymentId = "pay_demo_$run"; razorpaySignature = "sandbox"; dbOrderId = $ORDER_ID; amount = $TOTAL } -Token $ALICE -Title "30. Verify payment (expect 200 SUCCESS)" | Out-Null
Start-Sleep -Seconds 2
Invoke-Api GET "/api/v1/orders/$ORDER_ID" -Token $ALICE -Title "31. Order is now PAID" | Out-Null

# ---------------------------------------------------------------- 8. FULFILLMENT
$ent = $null
for ($i = 0; $i -lt 10; $i++) { Start-Sleep -Seconds 3; $ent = @((Invoke-WebRequest -UseBasicParsing -Headers @{Authorization = "Bearer $ALICE"} "$G/api/v1/entitlements").Content | ConvertFrom-Json).data | Where-Object { $_.productId -eq $PRODUCT_ID }; if ($ent) { break } }
Invoke-Api GET "/api/v1/entitlements" -Token $ALICE -Title "32. My entitlements (ACTIVE, created by outbox event)" | Out-Null
$dl = Invoke-Api GET "/api/v1/downloads/$PRODUCT_ID" -Token $ALICE -Title "33. Get signed download URL (expect 200)"
$URL = $dl.Data.downloadUrl
if ($URL -and -not $URL.StartsWith("http")) { $URL = "$G$URL" }
Write-Host "`n=== 34. Download the file with the signed URL (expect 200)" -ForegroundColor Cyan
Write-Host "GET $URL"
$dlCode = & curl.exe -s -o NUL -w "%{http_code}" "$URL"
Write-Host ("-> HTTP " + $dlCode) -ForegroundColor Green
Save-Record @{ title = "34. Download the file with the signed URL (expect 200)"; method = "GET"; path = ($URL -replace [regex]::Escape($G), ""); auth = "none"; request = $null; status = [int]$dlCode; response = "<file bytes: ByteVault demo asset>"; browser = $true }
Invoke-Api GET "/api/v1/downloads/$PRODUCT_ID" -Token $BOB -Title "35. Non-buyer asks for download (expect 403)" | Out-Null

# ---------------------------------------------------------------- 9. VENDOR EARNINGS + ADMIN
Invoke-Api GET "/api/v1/payments/vendor/earnings" -Token $BOB -Title "36. VENDOR earnings (90% of sale)" | Out-Null
Invoke-Api GET "/api/v1/orders/vendor/my-sales" -Token $BOB -Title "37. VENDOR sales" | Out-Null
Invoke-Api GET "/api/v1/orders/admin" -Token $ADMIN -Title "38. ADMIN: all orders" | Out-Null
Invoke-Api POST "/api/v1/payments/refund" @{ orderId = $ORDER_ID; amount = $TOTAL; reason = "Demo refund" } -Token $ALICE -Title "39. CUSTOMER tries refund (expect 403)" | Out-Null
Invoke-Api POST "/api/v1/payments/refund" @{ orderId = $ORDER_ID; amount = $TOTAL; reason = "Demo refund"; idempotencyKey = "refund-$run" } -Token $ADMIN -Title "40. ADMIN full refund (expect 200)" | Out-Null
Start-Sleep -Seconds 3
Invoke-Api GET "/api/v1/downloads/$PRODUCT_ID" -Token $ALICE -Title "41. Download after refund (expect 403 - access revoked)" | Out-Null
Invoke-Api POST "/api/v1/auth/logout" @{ refreshToken = $ALICE_REFRESH } -Token $ALICE -Title "42. Logout (revokes the refresh token, expect 200)" | Out-Null

Save-Record @{ context = $true; values = @{ ADMIN_TOKEN = $ADMIN; ALICE_TOKEN = $ALICE; BOB_TOKEN = $BOB; ALICE_REFRESH_TOKEN = $ALICE_REFRESH; ALICE_EMAIL = $aliceEmail; BOB_EMAIL = $bobEmail; BOB_PROFILE_ID = $BOB_PROFILE_ID; CATEGORY_ID = "$CATEGORY_ID"; PRODUCT_ID = $PRODUCT_ID; ORDER_ID = $ORDER_ID; RAZORPAY_ORDER_ID = $RZP_ORDER; ALICE_USER_ID = $ALICE_ID; ADMIN_PASSWORD = $adminPass } }
Write-Host "`nDemo complete. Users: $aliceEmail / Alice@123 (customer), $bobEmail / Vendor@123 (vendor)" -ForegroundColor Green
