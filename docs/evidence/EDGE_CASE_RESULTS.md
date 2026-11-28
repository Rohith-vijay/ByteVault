# Edge-Case Test Results

- Executed: 2026-11-28T14:58:49.046Z through `http://localhost:8080`
- **Result: 65/65 passed**

| Result | Area | Case | Expected | Actual | Note |
|---|---|---|---|---|---|
| PASS | auth | Register with blank body | 400 | 400 |  |
| PASS | auth | Register with malformed JSON | 400 | 400 |  |
| PASS | auth | Register with 5-char password | 400 | 400 |  |
| PASS | auth | Register with unknown role defaults safely (not ADMIN) | 200/400 | 200 |  |
| PASS | auth | Email is case-insensitive for duplicates | 409 | 409 |  |
| PASS | auth | Login unknown user -> 401 (no user enumeration) | 401 | 401 |  |
| PASS | auth | Refresh with garbage token | 400/401/404 | 400 |  |
| PASS | auth | Refresh token rotates (first use OK) | 200 | 200 |  |
| PASS | auth | Reusing an already-rotated refresh token is rejected | 400/401/403 | 400 |  |
| PASS | auth | Bearer with tampered JWT signature | 401 | 401 |  |
| PASS | auth | Spoofed X-User-Roles header is ignored | 403 | 403 |  |
| PASS | product | Negative price rejected | 400 | 400 |  |
| PASS | product | Zero price rejected | 400 | 400 |  |
| PASS | product | Invalid productType enum rejected | 400 | 400 |  |
| PASS | product | Physical product blocked (digital-only policy) | 400/403 | 400 |  |
| PASS | product | Customer cannot create vendor product | 403 | 403 |  |
| PASS | product | Vendor cannot edit another vendor's product | 403/404 | 403 |  |
| PASS | product | Draft product hidden from public catalog | 403/404 | 404 |  |
| PASS | product | Invalid status transition rejected | 400 | 400 |  |
| PASS | product | Approve unknown vendor profile -> 404 | 404 | 404 |  |
| PASS | product | Approve already-approved vendor is safe | 200/400/409 | 400 |  |
| PASS | cart | Add non-existent product | 400/404 | 404 |  |
| PASS | cart | Add draft (unpublished) product | 400/404 | 404 |  |
| PASS | cart | Quantity 0 rejected on add | 400 | 400 |  |
| PASS | cart | Negative quantity rejected | 400 | 400 |  |
| PASS | cart | Missing productId rejected | 400 | 400 |  |
| PASS | cart | Add same digital product twice keeps qty 1 | 200/400 | 200 |  |
| PASS | cart | Vendor cannot use cart | 403 | 403 |  |
| PASS | cart | Remove item not in cart is safe | 200/404 | 200 |  |
| PASS | order | Order with empty items | 400 | 400 |  |
| PASS | order | Order with null body | 400 | 400 |  |
| PASS | order | Order unknown product | 400/404 | 404 |  |
| PASS | order | Order draft (unpublished) product | 400/404 | 404 |  |
| PASS | order | Order with quantity 0 | 400 | 400 |  |
| PASS | order | Valid order (price from server, not client) | 200 | 200 |  |
| PASS | order | Other customer cannot read order | 403/404 | 403 |  |
| PASS | order | Other customer cannot cancel order | 403/404 | 403 |  |
| PASS | order | Customer cannot set order status | 403 | 403 |  |
| PASS | payment | Create payment with negative amount | 400 | 400 |  |
| PASS | payment | Create payment with bad currency | 400 | 400 |  |
| PASS | payment | Verify without razorpayOrderId | 400 | 400 |  |
| PASS | payment | Underpayment (pay 1, claim 99.5) does NOT mark order PAID | 200 | 200 |  |
| PASS | payment | Other customer cannot verify my payment | 403 | 403 |  |
| PASS | payment | Correct payment marks order PAID | 200 | 200 |  |
| PASS | payment | Cancel a PAID order is rejected | 400/409 | 400 |  |
| PASS | fulfill | Entitlement granted after payment | 200 | 200 |  |
| PASS | fulfill | Download without purchase (other customer) | 403 | 403 |  |
| PASS | fulfill | Download for unknown product | 403/404 | 403 |  |
| PASS | fulfill | Signed URL with expired timestamp rejected | 400/403 | 403 |  |
| PASS | fulfill | Signed URL without signature rejected | 400/403 | 403 |  |
| PASS | refund | Refund more than paid rejected | 400/409 | 400 |  |
| PASS | refund | Refund zero rejected | 400 | 400 |  |
| PASS | refund | Refund unknown order | 400/404 | 404 |  |
| PASS | refund | Vendor cannot refund | 403 | 403 |  |
| PASS | refund | Full refund by admin | 200 | 200 |  |
| PASS | refund | Same refund replayed (idempotency key) is safe | 200/409 | 200 |  |
| PASS | refund | Second refund on fully refunded order rejected | 400/409 | 400 |  |
| PASS | refund | Download denied after refund | 403 | 403 |  |
| PASS | refund | Vendor net earnings reversed to 0 after full refund | 200 | 200 |  |
| PASS | refund | Re-verify payment of refunded order rejected | 400/409 | 400 |  |
| PASS | http | Unknown route under /api | 403/404 | 404 |  |
| PASS | http | Wrong content type on JSON endpoint | 400/415 | 400 |  |
| PASS | http | Path traversal in download key rejected | 400/403 | 403 |  |
| PASS | http | Very long input handled (no 500) | 400/409 | 400 |  |
| PASS | http | SQL-injection-like email handled | 400/401 | 400 |  |
