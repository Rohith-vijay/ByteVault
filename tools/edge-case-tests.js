#!/usr/bin/env node
/**
 * ByteVault edge-case suite: abuse / boundary / state-machine cases through the API Gateway.
 * Usage: node tools/edge-case-tests.js     (stack must be running; reads ADMIN_PASSWORD from .env)
 * Writes docs/evidence/EDGE_CASE_RESULTS.md
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const G = process.env.GATEWAY_URL || 'http://localhost:8080';
const envFile = path.join(ROOT, '.env');
const env = {};
if (fs.existsSync(envFile)) for (const l of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) { const m = l.match(/^\s*([^#=]+?)\s*=\s*(.*)$/); if (m) env[m[1]] = m[2].trim(); }
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || env.ADMIN_PASSWORD || 'AdminPass123!';
const run = Date.now().toString(36);
const results = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(method, p, body, token, extraHeaders = {}) {
  const h = { ...extraHeaders };
  if (token) h.Authorization = `Bearer ${token}`;
  let payload;
  if (body !== undefined) { h['Content-Type'] = 'application/json'; payload = typeof body === 'string' ? body : JSON.stringify(body); }
  const res = await fetch(G + p, { method, headers: h, body: payload });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch {}
  return { status: res.status, json, data: json && json.data !== undefined ? json.data : json, text };
}
function check(area, name, res, expected, extra) {
  const exp = Array.isArray(expected) ? expected : [expected];
  let pass = exp.includes(res.status);
  let note = '';
  if (pass && extra) { const r = extra(res); if (r !== true) { pass = false; note = r; } }
  if (!pass && !note) note = (res.json && res.json.message) || res.text.slice(0, 140);
  results.push({ area, name, expected: exp.join('/'), actual: res.status, pass, note });
  console.log(`  [${pass ? 'PASS' : 'FAIL'}] ${area.padEnd(12)} ${name.padEnd(70)} ${res.status} ${pass ? '' : '<- ' + note}`);
  return res;
}

(async () => {
  console.log(`\nByteVault edge-case suite (run ${run})\n`);
  const admin = (await call('POST', '/api/v1/auth/login', { email: 'admin@bytevault.com', password: ADMIN_PASSWORD })).data.token;
  const mk = async (role, extra = {}) => {
    const email = `${role.toLowerCase()}.${run}.${Math.random().toString(36).slice(2, 6)}@example.com`;
    await call('POST', '/api/v1/auth/register', { email, password: 'Passw0rd!', fullName: role, role, ...extra });
    const l = (await call('POST', '/api/v1/auth/login', { email, password: 'Passw0rd!' })).data;
    return { email, token: l.token, refresh: l.refreshToken, id: l.userId };
  };
  const alice = await mk('CUSTOMER');
  const carol = await mk('CUSTOMER');
  const bob = await mk('VENDOR', { storeName: `Edge Store ${run}` });
  const pending = (await call('GET', '/api/v1/admin/vendors/pending', undefined, admin)).data || [];
  const prof = pending.find((v) => v.email === bob.email);
  await call('POST', `/api/v1/admin/vendors/${prof.id}/approve`, undefined, admin);

  // ---------------- AUTH
  check('auth', 'Register with blank body', await call('POST', '/api/v1/auth/register', {}), 400);
  check('auth', 'Register with malformed JSON', await call('POST', '/api/v1/auth/register', '{"email":'), 400);
  check('auth', 'Register with 5-char password', await call('POST', '/api/v1/auth/register', { email: `short.${run}@example.com`, password: '12345' }), 400);
  check('auth', 'Register with unknown role defaults safely (not ADMIN)', await call('POST', '/api/v1/auth/register', { email: `weird.${run}@example.com`, password: 'Passw0rd!', role: 'SUPERUSER' }), [200, 400],
    (r) => r.status === 400 || r.data.role === 'CUSTOMER' || `role=${r.data && r.data.role}`);
  check('auth', 'Email is case-insensitive for duplicates', await call('POST', '/api/v1/auth/register', { email: alice.email.toUpperCase(), password: 'Passw0rd!' }), 409);
  check('auth', 'Login unknown user -> 401 (no user enumeration)', await call('POST', '/api/v1/auth/login', { email: `nobody.${run}@example.com`, password: 'x' }), 401);
  check('auth', 'Refresh with garbage token', await call('POST', '/api/v1/auth/refresh', { refreshToken: 'not-a-real-token' }), [400, 401, 404]);
  const r1 = await call('POST', '/api/v1/auth/refresh', { refreshToken: alice.refresh });
  check('auth', 'Refresh token rotates (first use OK)', r1, 200);
  check('auth', 'Reusing an already-rotated refresh token is rejected', await call('POST', '/api/v1/auth/refresh', { refreshToken: alice.refresh }), [400, 401, 403]);
  alice.token = r1.data.token; alice.refresh = r1.data.refreshToken;
  check('auth', 'Bearer with tampered JWT signature', await call('GET', '/api/v1/users/me', undefined, alice.token.slice(0, -3) + 'abc'), 401);
  check('auth', 'Spoofed X-User-Roles header is ignored', await call('GET', '/api/v1/orders/admin', undefined, alice.token, { 'X-User-Roles': 'ROLE_ADMIN', 'X-User-Id': admin }), 403);

  // ---------------- PRODUCT
  const created = await call('POST', '/api/v1/products/vendor?publish=true', { name: `Edge Book ${run}`, price: 99.5, currency: 'INR', productType: 'DIGITAL' }, bob.token);
  const pid = created.data.id;
  const draft = await call('POST', '/api/v1/products/vendor', { name: `Edge Draft ${run}`, price: 50, productType: 'DIGITAL' }, bob.token);
  const draftId = draft.data.id;
  check('product', 'Negative price rejected', await call('POST', '/api/v1/products/vendor', { name: 'Neg', price: -5, productType: 'DIGITAL' }, bob.token), 400);
  check('product', 'Zero price rejected', await call('POST', '/api/v1/products/vendor', { name: 'Zero', price: 0, productType: 'DIGITAL' }, bob.token), 400);
  check('product', 'Invalid productType enum rejected', await call('POST', '/api/v1/products/vendor', { name: 'Bad', price: 5, productType: 'MAGIC' }, bob.token), 400);
  check('product', 'Physical product blocked (digital-only policy)', await call('POST', '/api/v1/products/vendor', { name: 'Phys', price: 5, productType: 'PHYSICAL' }, bob.token), [400, 403]);
  check('product', 'Customer cannot create vendor product', await call('POST', '/api/v1/products/vendor', { name: 'X', price: 5, productType: 'DIGITAL' }, alice.token), 403);
  const bob2 = await mk('VENDOR', { storeName: `Other Store ${run}` });
  const p2 = (await call('GET', '/api/v1/admin/vendors/pending', undefined, admin)).data.find((v) => v.email === bob2.email);
  await call('POST', `/api/v1/admin/vendors/${p2.id}/approve`, undefined, admin);
  check('product', 'Vendor cannot edit another vendor\'s product', await call('PUT', `/api/v1/products/vendor/${pid}`, { name: 'Hijack', price: 1, productType: 'DIGITAL' }, bob2.token), [403, 404]);
  check('product', 'Draft product hidden from public catalog', await call('GET', `/api/v1/products/${draftId}`), [403, 404]);
  check('product', 'Invalid status transition rejected', await call('PATCH', `/api/v1/products/${pid}/status?status=NOT_A_STATUS`, undefined, admin), 400);
  check('product', 'Approve unknown vendor profile -> 404', await call('POST', `/api/v1/admin/vendors/00000000-0000-0000-0000-000000000000/approve`, undefined, admin), 404);
  check('product', 'Approve already-approved vendor is safe', await call('POST', `/api/v1/admin/vendors/${prof.id}/approve`, undefined, admin), [200, 400, 409]);

  // ---------------- CART
  check('cart', 'Add non-existent product', await call('POST', '/api/v1/cart/items', { productId: '11111111-2222-3333-4444-555555555555', quantity: 1 }, alice.token), [400, 404]);
  check('cart', 'Add draft (unpublished) product', await call('POST', '/api/v1/cart/items', { productId: draftId, quantity: 1 }, alice.token), [400, 404]);
  check('cart', 'Quantity 0 rejected on add', await call('POST', '/api/v1/cart/items', { productId: pid, quantity: 0 }, alice.token), 400);
  check('cart', 'Negative quantity rejected', await call('POST', '/api/v1/cart/items', { productId: pid, quantity: -3 }, alice.token), 400);
  check('cart', 'Missing productId rejected', await call('POST', '/api/v1/cart/items', { quantity: 1 }, alice.token), 400);
  check('cart', 'Add same digital product twice keeps qty 1', await (async () => { await call('POST', '/api/v1/cart/items', { productId: pid, quantity: 1 }, alice.token); return call('POST', '/api/v1/cart/items', { productId: pid, quantity: 1 }, alice.token); })(), [200, 400],
    (r) => r.status === 400 || ((r.data.items || []).find((i) => i.productId === pid) || {}).quantity === 1 || 'quantity > 1');
  check('cart', 'Vendor cannot use cart', await call('GET', '/api/v1/cart', undefined, bob.token), 403);
  check('cart', 'Remove item not in cart is safe', await call('DELETE', `/api/v1/cart/items/11111111-2222-3333-4444-555555555555`, undefined, alice.token), [200, 404]);

  // ---------------- ORDER
  check('order', 'Order with empty items', await call('POST', '/api/v1/orders', { items: [] }, alice.token), 400);
  check('order', 'Order with null body', await call('POST', '/api/v1/orders', undefined, alice.token, { 'Content-Type': 'application/json' }), 400);
  check('order', 'Order unknown product', await call('POST', '/api/v1/orders', { items: [{ productId: '11111111-2222-3333-4444-555555555555', quantity: 1 }] }, alice.token), [400, 404]);
  check('order', 'Order draft (unpublished) product', await call('POST', '/api/v1/orders', { items: [{ productId: draftId, quantity: 1 }] }, alice.token), [400, 404]);
  check('order', 'Order with quantity 0', await call('POST', '/api/v1/orders', { items: [{ productId: pid, quantity: 0 }] }, alice.token), 400);
  const o = check('order', 'Valid order (price from server, not client)', await call('POST', '/api/v1/orders', { items: [{ productId: pid, quantity: 1, unitPrice: 0.01 }], totalAmount: 0.01 }, alice.token), 200,
    (r) => Number(r.data.totalAmount) === 99.5 || `total=${r.data.totalAmount}`);
  const orderId = o.data.id;
  check('order', 'Other customer cannot read order', await call('GET', `/api/v1/orders/${orderId}`, undefined, carol.token), [403, 404]);
  check('order', 'Other customer cannot cancel order', await call('POST', `/api/v1/orders/${orderId}/cancel`, { reason: 'x' }, carol.token), [403, 404]);
  check('order', 'Customer cannot set order status', await call('PATCH', `/api/v1/orders/${orderId}/status?status=PAID`, undefined, alice.token), 403);

  // ---------------- PAYMENT
  check('payment', 'Create payment with negative amount', await call('POST', '/api/v1/payments/create-order', { amount: -1, currency: 'INR', receipt: orderId }, alice.token), 400);
  check('payment', 'Create payment with bad currency', await call('POST', '/api/v1/payments/create-order', { amount: 99.5, currency: 'RUPEES', receipt: orderId }, alice.token), 400);
  check('payment', 'Verify without razorpayOrderId', await call('POST', '/api/v1/payments/verify', { dbOrderId: orderId }, alice.token), 400);
  // underpayment attack: Razorpay order for 1 INR, then claim full amount
  const cheap = await call('POST', '/api/v1/payments/create-order', { amount: 1, currency: 'INR', receipt: orderId }, alice.token);
  await call('POST', '/api/v1/payments/verify', { razorpayOrderId: cheap.data.orderId, razorpayPaymentId: `pay_cheap_${run}`, razorpaySignature: 'sandbox', dbOrderId: orderId, amount: 99.5 }, alice.token);
  await sleep(1500);
  check('payment', 'Underpayment (pay 1, claim 99.5) does NOT mark order PAID', await call('GET', `/api/v1/orders/${orderId}`, undefined, alice.token), 200,
    (r) => r.data.status !== 'PAID' || 'order became PAID after 1 INR payment!');
  const good = await call('POST', '/api/v1/payments/create-order', { amount: 99.5, currency: 'INR', receipt: orderId }, alice.token);
  check('payment', 'Other customer cannot verify my payment', await call('POST', '/api/v1/payments/verify', { razorpayOrderId: good.data.orderId, razorpayPaymentId: 'pay_x', razorpaySignature: 'sandbox', dbOrderId: orderId, userId: alice.id, amount: 99.5 }, carol.token), [403]);
  check('payment', 'Correct payment marks order PAID', await (async () => { await call('POST', '/api/v1/payments/verify', { razorpayOrderId: good.data.orderId, razorpayPaymentId: `pay_ok_${run}`, razorpaySignature: 'sandbox', dbOrderId: orderId, amount: 99.5 }, alice.token); await sleep(1500); return call('GET', `/api/v1/orders/${orderId}`, undefined, alice.token); })(), 200,
    (r) => r.data.status === 'PAID' || `status=${r.data.status}`);
  check('payment', 'Cancel a PAID order is rejected', await call('POST', `/api/v1/orders/${orderId}/cancel`, { reason: 'late' }, alice.token), [400, 409]);
  let ent = false;
  for (let i = 0; i < 10 && !ent; i++) { await sleep(2000); ent = ((await call('GET', '/api/v1/entitlements', undefined, alice.token)).data || []).some((e) => e.productId === pid); }
  check('fulfill', 'Entitlement granted after payment', { status: ent ? 200 : 0, text: '' }, 200);
  check('fulfill', 'Download without purchase (other customer)', await call('GET', `/api/v1/downloads/${pid}`, undefined, carol.token), 403);
  check('fulfill', 'Download for unknown product', await call('GET', `/api/v1/downloads/11111111-2222-3333-4444-555555555555`, undefined, alice.token), [403, 404]);
  check('fulfill', 'Signed URL with expired timestamp rejected', await call('GET', `/api/v1/products/assets/download?key=x&expires=1000&signature=abc`), [400, 403]);
  check('fulfill', 'Signed URL without signature rejected', await call('GET', `/api/v1/products/assets/download?key=x`), [400, 403]);

  // ---------------- REFUND
  check('refund', 'Refund more than paid rejected', await call('POST', '/api/v1/payments/refund', { orderId, amount: 1000, reason: 'too much' }, admin), [400, 409]);
  check('refund', 'Refund zero rejected', await call('POST', '/api/v1/payments/refund', { orderId, amount: 0, reason: 'zero' }, admin), 400);
  check('refund', 'Refund unknown order', await call('POST', '/api/v1/payments/refund', { orderId: '11111111-2222-3333-4444-555555555555', amount: 1, reason: 'x' }, admin), [400, 404]);
  check('refund', 'Vendor cannot refund', await call('POST', '/api/v1/payments/refund', { orderId, amount: 99.5, reason: 'x' }, bob.token), 403);
  check('refund', 'Full refund by admin', await call('POST', '/api/v1/payments/refund', { orderId, amount: 99.5, reason: 'edge', idempotencyKey: `rf-${run}` }, admin), 200);
  check('refund', 'Same refund replayed (idempotency key) is safe', await call('POST', '/api/v1/payments/refund', { orderId, amount: 99.5, reason: 'edge', idempotencyKey: `rf-${run}` }, admin), [200, 409],
    (r) => r.status !== 200 || true);
  check('refund', 'Second refund on fully refunded order rejected', await call('POST', '/api/v1/payments/refund', { orderId, amount: 99.5, reason: 'again', idempotencyKey: `rf2-${run}` }, admin), [400, 409]);
  await sleep(2000);
  check('refund', 'Download denied after refund', await call('GET', `/api/v1/downloads/${pid}`, undefined, alice.token), 403);
  const earn = await call('GET', '/api/v1/payments/vendor/earnings', undefined, bob.token);
  check('refund', 'Vendor net earnings reversed to 0 after full refund', earn, 200, (r) => Number(r.data.netEarnings) === 0 || `net=${r.data.netEarnings}`);
  check('refund', 'Re-verify payment of refunded order rejected', await call('POST', '/api/v1/payments/verify', { razorpayOrderId: good.data.orderId, razorpayPaymentId: `pay_ok_${run}`, razorpaySignature: 'sandbox', dbOrderId: orderId, amount: 99.5 }, alice.token), [400, 409]);

  // ---------------- HTTP / GATEWAY
  check('http', 'Unknown route under /api', await call('GET', '/api/v1/does-not-exist', undefined, alice.token), [403, 404]);
  check('http', 'Wrong content type on JSON endpoint', await call('POST', '/api/v1/auth/login', 'email=a', undefined, { 'Content-Type': 'text/plain' }), [400, 415]);
  check('http', 'Path traversal in download key rejected', await call('GET', `/api/v1/products/assets/download?key=../../.env&expires=9999999999&signature=abc`), [400, 403]);
  check('http', 'Very long input handled (no 500)', await call('POST', '/api/v1/auth/register', { email: 'a'.repeat(5000) + '@x.com', password: 'Passw0rd!' }), [400, 409]);
  check('http', 'SQL-injection-like email handled', await call('POST', '/api/v1/auth/login', { email: "' OR 1=1 --@x.com", password: 'x' }), [400, 401]);

  const passed = results.filter((r) => r.pass).length;
  console.log(`\nRESULT: ${passed}/${results.length} edge cases passed\n`);
  let md = `# Edge-Case Test Results\n\n- Executed: ${new Date().toISOString()} through \`${G}\`\n- **Result: ${passed}/${results.length} passed**\n\n| Result | Area | Case | Expected | Actual | Note |\n|---|---|---|---|---|---|\n`;
  for (const r of results) md += `| ${r.pass ? 'PASS' : '**FAIL**'} | ${r.area} | ${r.name} | ${r.expected} | ${r.actual} | ${String(r.note || '').replace(/\|/g, '\\|').slice(0, 120)} |\n`;
  fs.mkdirSync(path.join(ROOT, 'docs', 'evidence'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'docs', 'evidence', 'EDGE_CASE_RESULTS.md'), md);
  process.exitCode = passed === results.length ? 0 : 1;
})().catch((e) => { console.error(e); process.exitCode = 1; });
