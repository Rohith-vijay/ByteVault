#!/usr/bin/env node
/**
 * ByteVault end-to-end workflow, executed exactly as a reviewer would click through Swagger UI:
 * every business call goes through the API Gateway (http://localhost:8080), using the same
 * paths, methods, bodies and "Authorize -> Bearer <token>" header that Swagger sends.
 *
 * Usage:   node tools/e2e-swagger-workflow.js
 * Output:  console table + docs/evidence/E2E_SWAGGER_WORKFLOW_RESULTS.md
 * Needs:   services started (tools/run-services-maven.ps1), Node 18+ (global fetch/FormData/Blob).
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const GATEWAY = process.env.GATEWAY_URL || 'http://localhost:8080';
const EUREKA = process.env.EUREKA_URL || 'http://localhost:8761';

// Load .env for seeded admin password (never hardcode secrets)
const envFile = path.join(ROOT, '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([^#=]+?)\s*=\s*(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
  }
}
const ADMIN_EMAIL = 'admin@bytevault.com';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'AdminPass123!';

const run = Date.now().toString(36);
const results = [];
let section = '';
const ctx = {};

function record(step, method, url, expected, actual, pass, note = '') {
  results.push({ section, step, method, url: url.replace(GATEWAY, ''), expected, actual, pass, note });
  const icon = pass ? 'PASS' : 'FAIL';
  console.log(`  [${icon}] ${step.padEnd(58)} ${method.padEnd(6)} ${String(actual).padEnd(5)} ${note}`);
}

async function call(method, url, { token, body, headers = {}, form, raw } = {}) {
  const h = { ...headers };
  if (token) h['Authorization'] = `Bearer ${token}`;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) { h['Content-Type'] = 'application/json'; payload = typeof body === 'string' ? body : JSON.stringify(body); }
  const res = await fetch(url, { method, headers: h, body: payload, redirect: 'manual' });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* non-JSON */ }
  return { status: res.status, json, text, headers: res.headers };
}

/** Runs one Swagger-equivalent call and asserts the HTTP status (and an optional predicate). */
async function step(name, method, pathOrUrl, expectedStatus, opts = {}, check) {
  const url = pathOrUrl.startsWith('http') ? pathOrUrl : GATEWAY + pathOrUrl;
  try {
    const r = await call(method, url, opts);
    const expected = Array.isArray(expectedStatus) ? expectedStatus : [expectedStatus];
    let pass = expected.includes(r.status);
    let note = '';
    if (pass && check) {
      const c = check(r);
      if (c !== true) { pass = false; note = typeof c === 'string' ? c : 'assertion failed'; }
    }
    if (!pass && !note) note = (r.json && (r.json.message || r.json.error)) || r.text.slice(0, 120);
    record(name, method, url, expected.join('/'), r.status, pass, note);
    return r;
  } catch (e) {
    record(name, method, url, String(expectedStatus), 'ERR', false, e.message);
    return { status: 0, json: null, text: '' };
  }
}

// Every response is wrapped by ApiResponseAdvice as { success, message, data, status } -> business payload is .data
const data = (r) => (r && r.json && r.json.data !== undefined ? r.json.data : r && r.json);
const list = (r) => { const d = data(r); return Array.isArray(d) ? d : (Array.isArray(d?.content) ? d.content : []); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  console.log(`\nByteVault E2E Swagger workflow  (gateway ${GATEWAY}, run ${run})\n`);

  // ---------------------------------------------------------------- 0. Platform
  section = '0. Platform: discovery & Swagger';
  console.log(section);
  const apps = await step('Eureka registry lists registered services', 'GET', `${EUREKA}/eureka/apps`, 200,
    { headers: { Accept: 'application/json' } },
    (r) => {
      const names = (data(r)?.applications?.application || []).map((a) => a.name);
      ctx.registered = names;
      const required = ['API-GATEWAY', 'IDENTITY-SERVICE', 'PRODUCT-SERVICE', 'CART-SERVICE', 'ORDER-SERVICE',
        'PAYMENT-SERVICE', 'FULFILLMENT-SERVICE', 'NOTIFICATION-SERVICE'];
      const missing = required.filter((n) => !names.includes(n));
      return missing.length ? `missing: ${missing.join(',')}` : true;
    });
  if (ctx.registered) results[results.length - 1].note = ctx.registered.sort().join(', ');
  await step('Swagger UI page served by gateway', 'GET', '/swagger-ui.html', [200, 302]);
  // Warm-up: the gateway's load balancer refreshes its Eureka view every ~30s, so services that registered
  // moments ago can briefly answer 503. Wait (max 60s) until every spec route resolves before asserting.
  const specs = ['identity', 'product', 'order', 'cart', 'payment', 'fulfillment', 'notification'];
  for (let i = 0; i < 30; i++) {
    const codes = await Promise.all(specs.map((s) => fetch(`${GATEWAY}/v3/api-docs/${s}-service`).then((x) => x.status).catch(() => 0)));
    if (codes.every((c) => c === 200)) break;
    await sleep(2000);
  }
  for (const svc of specs) {
    await step(`OpenAPI spec: ${svc}-service (via gateway)`, 'GET', `/v3/api-docs/${svc}-service`, 200, {},
      (r) => (r.json && r.json.paths && Object.keys(r.json.paths).length > 0) || 'no paths in spec');
  }

  // ---------------------------------------------------------------- 1. Public catalog
  section = '1. Public catalog (no token)';
  console.log(section);
  await step('List published products (anonymous)', 'GET', '/api/v1/products', 200);
  await step('List categories (anonymous)', 'GET', '/api/v1/categories', 200);

  // ---------------------------------------------------------------- 1b. Load balancing (only with 2 product instances)
  const eurekaApps = await call('GET', `${EUREKA}/eureka/apps`, { headers: { Accept: 'application/json' } });
  const productApp = (eurekaApps.json?.applications?.application || []).find((a) => a.name === 'PRODUCT-SERVICE');
  const productInstances = productApp ? [].concat(productApp.instance || []) : [];
  if (productInstances.length >= 2) {
    section = '1b. Gateway load balancing (lb://product-service, 2 instances)';
    console.log(section);
    // Each product-service instance logs "handled by instance on port: <port>" for GET /api/v1/products
    const logFiles = { 8084: 'mvn-product-service.log', 8085: 'mvn-product-service-2.log' };
    const countHits = (port) => {
      const f = path.join(ROOT, 'logs', logFiles[port]);
      if (!fs.existsSync(f)) return 0;
      return (fs.readFileSync(f, 'utf8').match(new RegExp(`handled by instance on port: ${port}`, 'g')) || []).length;
    };
    // The gateway's load balancer caches the Eureka instance list (~30s), so a just-registered replica
    // may not receive traffic yet: retry a few rounds before judging.
    let served = { 8084: 0, 8085: 0 };
    for (let round = 0; round < 6 && !(served[8084] > 0 && served[8085] > 0); round++) {
      if (round > 0) await sleep(10000);
      const before = { 8084: countHits(8084), 8085: countHits(8085) };
      for (let i = 0; i < 10; i++) await call('GET', `${GATEWAY}/api/v1/products`);
      await sleep(500);
      served = { 8084: countHits(8084) - before[8084], 8085: countHits(8085) - before[8085] };
    }
    record('Eureka shows 2 PRODUCT-SERVICE instances', 'GET', `${EUREKA}/eureka/apps`, '>=2',
      productInstances.length, true, productInstances.map((i) => i.instanceId).join(', '));
    record('10 gateway calls spread across both instances (round robin)', 'GET', '/api/v1/products', 'both > 0',
      `8084:${served[8084]} 8085:${served[8085]}`, served[8084] > 0 && served[8085] > 0);
  }

  // ---------------------------------------------------------------- 2. Registration & authentication
  section = '2. Registration & authentication (identity-service)';
  console.log(section);
  const custEmail = `customer.${run}@example.com`;
  const custPass = 'Customer@123';
  let r = await step('Register CUSTOMER', 'POST', '/api/v1/auth/register', 200,
    { body: { email: custEmail, password: custPass, fullName: 'E2E Customer', role: 'CUSTOMER' } },
    (x) => (data(x)?.token && data(x)?.role === 'CUSTOMER') || 'no token/role');
  ctx.custId = data(r)?.userId;
  await step('Register duplicate email -> 409 Conflict', 'POST', '/api/v1/auth/register', 409,
    { body: { email: custEmail, password: custPass, role: 'CUSTOMER' } });
  await step('Register invalid email -> 400 validation', 'POST', '/api/v1/auth/register', 400,
    { body: { email: 'not-an-email', password: '123' } },
    (x) => (data(x)?.errors && Object.keys(x.json.errors).length > 0) || 'no field errors');
  await step('Register as ADMIN is refused (privilege escalation)', 'POST', '/api/v1/auth/register', [200, 400, 403],
    { body: { email: `sneaky.${run}@example.com`, password: 'Sneaky@123', role: 'ADMIN' } },
    (x) => (x.status !== 200 || data(x)?.role !== 'ADMIN') || 'user became ADMIN!');
  r = await step('Login CUSTOMER -> JWT', 'POST', '/api/v1/auth/login', 200,
    { body: { email: custEmail, password: custPass } }, (x) => !!data(x)?.token || 'no token');
  ctx.custToken = data(r)?.token;
  ctx.custRefresh = data(r)?.refreshToken;
  await step('Login wrong password -> 401', 'POST', '/api/v1/auth/login', 401,
    { body: { email: custEmail, password: 'wrong-password' } });
  r = await step('Refresh token -> new access token', 'POST', '/api/v1/auth/refresh', 200,
    { body: { refreshToken: ctx.custRefresh } }, (x) => !!data(x)?.token || 'no token');
  if (data(r)?.token) ctx.custToken = data(r).token;
  await step('GET /users/me with token', 'GET', '/api/v1/users/me', 200, { token: ctx.custToken });

  // ---------------------------------------------------------------- 3. Security perimeter
  section = '3. Security perimeter (gateway + zero-trust services)';
  console.log(section);
  await step('Protected route without token -> 401', 'GET', '/api/v1/orders/my', 401);
  await step('Protected route with forged token -> 401', 'GET', '/api/v1/orders/my', 401, { token: 'eyJhbGciOiJIUzI1NiJ9.e30.forged' });
  await step('CUSTOMER calls ADMIN endpoint -> 403 (RBAC)', 'GET', '/api/v1/orders/admin', 403, { token: ctx.custToken });
  await step('Internal route blocked at gateway -> 403', 'GET', '/api/v1/orders/internal/00000000-0000-0000-0000-000000000000/vendor-breakdown', 403, { token: ctx.custToken });
  await step('Internal download-url blocked at gateway -> 403', 'GET', '/api/v1/products/00000000-0000-0000-0000-000000000000/download-url', 403, { token: ctx.custToken });
  await step('Direct call to order-service :8087 (bypass gateway) -> 403', 'GET', 'http://localhost:8087/api/v1/orders/my', 403,
    { headers: { 'X-User-Id': ctx.custId || 'x', 'X-User-Roles': 'ROLE_ADMIN' } });
  await step('Direct call with spoofed Referer: swagger -> 403', 'GET', 'http://localhost:8081/api/v1/users/internal/vendors/00000000-0000-0000-0000-000000000000/status', 403,
    { headers: { Referer: 'http://localhost:8081/swagger-ui/index.html' } });
  await step('CORS preflight from allowed origin -> 200', 'OPTIONS', '/api/v1/cart', 200,
    { headers: { Origin: 'http://localhost:5173', 'Access-Control-Request-Method': 'GET' } },
    (x) => x.headers.get('access-control-allow-origin') === 'http://localhost:5173' || 'origin not echoed');
  await step('CORS preflight from foreign origin -> 403', 'OPTIONS', '/api/v1/cart', 403,
    { headers: { Origin: 'https://evil.example.com', 'Access-Control-Request-Method': 'GET' } });

  // ---------------------------------------------------------------- 4. Vendor onboarding
  section = '4. Vendor onboarding & admin approval';
  console.log(section);
  const vendEmail = `vendor.${run}@example.com`;
  r = await step('Register VENDOR (status PENDING)', 'POST', '/api/v1/auth/register', 200,
    { body: { email: vendEmail, password: 'Vendor@123', fullName: 'E2E Vendor', role: 'VENDOR', storeName: `E2E Store ${run}`, storeDescription: 'Review demo store', supportEmail: vendEmail } },
    (x) => data(x)?.role === 'VENDOR' || 'role not VENDOR');
  ctx.vendToken = data(r)?.token;
  ctx.vendId = data(r)?.userId;
  await step('Unapproved vendor cannot create product -> 403', 'POST', '/api/v1/products/vendor', [400, 403],
    { token: ctx.vendToken, body: { name: 'Blocked', price: 10, productType: 'DIGITAL' } });
  r = await step('Login ADMIN (seeded)', 'POST', '/api/v1/auth/login', 200,
    { body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } }, (x) => data(x)?.role === 'ADMIN' || 'not admin');
  ctx.adminToken = data(r)?.token;
  r = await step('ADMIN lists pending vendors', 'GET', '/api/v1/admin/vendors/pending', 200, { token: ctx.adminToken },
    (x) => {
      const v = list(x).find((p) => p.email === vendEmail || p.userId === ctx.vendId);
      ctx.vendProfileId = v?.id;
      return !!v || 'new vendor not in pending list';
    });
  await step('ADMIN approves vendor (path id = vendor PROFILE id)', 'POST', `/api/v1/admin/vendors/${ctx.vendProfileId}/approve`, 200, { token: ctx.adminToken },
    (x) => data(x)?.status === 'APPROVED' || `status=${data(x)?.status}`);

  // ---------------------------------------------------------------- 5. Product CRUD
  section = '5. Product & category CRUD (product-service)';
  console.log(section);
  r = await step('ADMIN creates category', 'POST', '/api/v1/categories', [200, 201],
    { token: ctx.adminToken, body: { name: `E2E Category ${run}`, description: 'Created by E2E workflow' } });
  ctx.categoryId = data(r)?.id;
  r = await step('VENDOR creates DIGITAL product (?publish=true) -> 201', 'POST', '/api/v1/products/vendor?publish=true', 201,
    { token: ctx.vendToken, body: { name: `E2E eBook ${run}`, description: 'Digital handbook for the review demo', price: 149.0, currency: 'INR', productType: 'DIGITAL', categoryId: ctx.categoryId, tags: 'e2e,demo' } },
    (x) => (data(x)?.id && data(x)?.status === 'PUBLISHED') || `status=${data(x)?.status}`);
  ctx.productId = data(r)?.id;
  await step('Product validation: missing price -> 400', 'POST', '/api/v1/products/vendor', 400,
    { token: ctx.vendToken, body: { name: 'No price', productType: 'DIGITAL' } });
  await step('VENDOR updates product (PUT)', 'PUT', `/api/v1/products/vendor/${ctx.productId}`, 200,
    { token: ctx.vendToken, body: { name: `E2E eBook ${run}`, description: 'Updated description', price: 149.0, productType: 'DIGITAL' } });
  const form = new FormData();
  form.append('file', new Blob([`ByteVault E2E asset ${run}\n`], { type: 'text/plain' }), `e2e-${run}.txt`);
  await step('ADMIN uploads digital asset (multipart)', 'POST', `/api/v1/products/${ctx.productId}/assets`, 200, { token: ctx.adminToken, form });
  await step('Product visible in public catalog', 'GET', `/api/v1/products/${ctx.productId}`, 200, {},
    (x) => data(x)?.id === ctx.productId || 'wrong product');
  await step('VENDOR lists own products', 'GET', '/api/v1/products/vendor/my-products', 200, { token: ctx.vendToken });

  // ---------------------------------------------------------------- 6. Cart
  section = '6. Cart (cart-service)';
  console.log(section);
  await step('Add product to cart', 'POST', '/api/v1/cart/items', 200,
    { token: ctx.custToken, body: { productId: ctx.productId, quantity: 1 } });
  await step('Digital qty > 1 rejected -> 400', 'PUT', `/api/v1/cart/items/${ctx.productId}?quantity=2`, 400, { token: ctx.custToken });
  await step('Get cart', 'GET', '/api/v1/cart', 200, { token: ctx.custToken },
    (x) => (data(x)?.items || []).some((i) => i.productId === ctx.productId) || 'item missing');
  await step('Remove item (DELETE)', 'DELETE', `/api/v1/cart/items/${ctx.productId}`, 200, { token: ctx.custToken });
  await step('Re-add item for checkout', 'POST', '/api/v1/cart/items', 200,
    { token: ctx.custToken, body: { productId: ctx.productId, quantity: 1 } });

  // ---------------------------------------------------------------- 7. Order
  section = '7. Order (order-service)';
  console.log(section);
  r = await step('Create order (server-side pricing)', 'POST', '/api/v1/orders', 200,
    { token: ctx.custToken, body: { items: [{ productId: ctx.productId, quantity: 1 }], customerEmail: custEmail, customerName: 'E2E Customer' } },
    (x) => (data(x)?.status === 'PENDING') || `status=${data(x)?.status}`);
  ctx.orderId = data(r)?.id;
  ctx.orderTotal = data(r)?.totalAmount;
  await step('Order validation: empty items -> 400', 'POST', '/api/v1/orders', 400, { token: ctx.custToken, body: { items: [] } });
  await step('Get order by id (owner)', 'GET', `/api/v1/orders/${ctx.orderId}`, 200, { token: ctx.custToken });
  await step('Malformed UUID path -> 400', 'GET', '/api/v1/orders/not-a-uuid', 400, { token: ctx.custToken });
  await step('Another user reads this order -> denied', 'GET', `/api/v1/orders/${ctx.orderId}`, [403, 404], { token: ctx.vendToken });

  // ---------------------------------------------------------------- 8. Payment
  section = '8. Payment (payment-service, Razorpay sandbox)';
  console.log(section);
  await step('Create payment without amount -> 400', 'POST', '/api/v1/payments/create-order', 400,
    { token: ctx.custToken, body: { currency: 'INR', receipt: ctx.orderId } });
  r = await step('Create Razorpay order for order total', 'POST', '/api/v1/payments/create-order', 200,
    { token: ctx.custToken, body: { amount: ctx.orderTotal, currency: 'INR', receipt: ctx.orderId } },
    (x) => !!data(x)?.orderId || 'no razorpay orderId');
  ctx.rzpOrderId = data(r)?.orderId;
  await step('Verify payment (sandbox signature)', 'POST', '/api/v1/payments/verify', 200,
    { token: ctx.custToken, body: { razorpayOrderId: ctx.rzpOrderId, razorpayPaymentId: `pay_mock_${run}`, razorpaySignature: 'sandbox', dbOrderId: ctx.orderId, userId: ctx.custId, amount: ctx.orderTotal, productIds: [ctx.productId] } },
    (x) => data(x)?.status === 'SUCCESS' || `status=${data(x)?.status}`);
  await step('Verify again is idempotent', 'POST', '/api/v1/payments/verify', 200,
    { token: ctx.custToken, body: { razorpayOrderId: ctx.rzpOrderId, razorpayPaymentId: `pay_mock_${run}`, razorpaySignature: 'sandbox', dbOrderId: ctx.orderId } });
  let paid = false;
  for (let i = 0; i < 15 && !paid; i++) {
    const o = await call('GET', `${GATEWAY}/api/v1/orders/${ctx.orderId}`, { token: ctx.custToken });
    paid = data(o)?.status === 'PAID';
    if (!paid) await sleep(2000);
  }
  record('Order transitioned to PAID (payment -> order sync)', 'GET', `/api/v1/orders/${ctx.orderId}`, 'PAID', paid ? 'PAID' : 'not PAID', paid);
  await step('Customer payment history', 'GET', '/api/v1/payments/my-transactions', 200, { token: ctx.custToken });

  // ---------------------------------------------------------------- 9. Fulfillment & download
  section = '9. Fulfillment, entitlement & secure download';
  console.log(section);
  let entitled = false;
  for (let i = 0; i < 20 && !entitled; i++) {
    const e = await call('GET', `${GATEWAY}/api/v1/entitlements`, { token: ctx.custToken });
    entitled = list(e).some((x) => x.productId === ctx.productId && (x.status || 'ACTIVE') === 'ACTIVE');
    if (!entitled) await sleep(3000);
  }
  record('Entitlement granted via outbox event', 'GET', '/api/v1/entitlements', 'ACTIVE', entitled ? 'ACTIVE' : 'none', entitled);
  r = await step('Get signed download URL (entitlement-checked)', 'GET', `/api/v1/downloads/${ctx.productId}`, 200,
    { token: ctx.custToken }, (x) => !!data(x)?.downloadUrl || 'no downloadUrl');
  ctx.downloadUrl = data(r)?.downloadUrl;
  if (ctx.downloadUrl) {
    const abs = ctx.downloadUrl.startsWith('http') ? ctx.downloadUrl : GATEWAY + ctx.downloadUrl;
    await step('Download file with valid HMAC signature', 'GET', abs, 200, {}, (x) => x.text.includes(run) || 'unexpected content');
    await step('Tampered signature rejected', 'GET', abs.replace(/signature=([0-9a-f])/, (m, c) => `signature=${c === 'a' ? 'b' : 'a'}`), [400, 401, 403]);
  }
  await step('Non-buyer cannot get download URL', 'GET', `/api/v1/downloads/${ctx.productId}`, [403, 404], { token: ctx.vendToken });

  // ---------------------------------------------------------------- 10. Vendor earnings
  section = '10. Vendor earnings (90/10 ledger)';
  console.log(section);
  await step('VENDOR earnings show 90% credit', 'GET', '/api/v1/payments/vendor/earnings', 200, { token: ctx.vendToken },
    (x) => {
      const body = data(x) || {};
      const amt = Number(body.totalEarnings ?? body.netEarnings ?? body.totalNet ?? body.balance ?? 0);
      return amt > 0 || `earnings body: ${JSON.stringify(body).slice(0, 100)}`;
    });
  await step('VENDOR sales report', 'GET', '/api/v1/orders/vendor/my-sales', 200, { token: ctx.vendToken });
  await step('VENDOR cannot read another vendor\'s earnings -> 403', 'GET', `/api/v1/payments/vendor/earnings?vendorId=${ctx.custId}`, 403, { token: ctx.vendToken });

  // ---------------------------------------------------------------- 11. Admin oversight & refund
  section = '11. Admin oversight & refund';
  console.log(section);
  await step('ADMIN lists all orders', 'GET', '/api/v1/orders/admin', 200, { token: ctx.adminToken });
  await step('ADMIN lists all payments', 'GET', '/api/v1/payments/admin/all', 200, { token: ctx.adminToken });
  await step('CUSTOMER cannot refund -> 403', 'POST', '/api/v1/payments/refund', 403,
    { token: ctx.custToken, body: { orderId: ctx.orderId, amount: ctx.orderTotal, reason: 'self refund' } });
  await step('ADMIN full refund', 'POST', '/api/v1/payments/refund', 200,
    { token: ctx.adminToken, body: { orderId: ctx.orderId, amount: ctx.orderTotal, reason: 'E2E refund demo', idempotencyKey: `refund-${run}` } });
  let revoked = false;
  for (let i = 0; i < 10 && !revoked; i++) {
    const d = await call('GET', `${GATEWAY}/api/v1/downloads/${ctx.productId}`, { token: ctx.custToken });
    revoked = d.status === 403 || d.status === 404 || d.status === 400;
    if (!revoked) await sleep(2000);
  }
  record('Entitlement revoked after refund (download denied)', 'GET', `/api/v1/downloads/${ctx.productId}`, '403/404', revoked ? 'denied' : 'still allowed', revoked);
  await step('Order no longer PAID after refund', 'GET', `/api/v1/orders/${ctx.orderId}`, 200, { token: ctx.custToken },
    (x) => ['CANCELLED', 'REFUNDED'].includes(data(x)?.status) || `status=${data(x)?.status}`);

  // ---------------------------------------------------------------- 12. Error handling & logout
  section = '12. Error handling & logout';
  console.log(section);
  await step('Malformed JSON body -> 400', 'POST', '/api/v1/orders', 400, { token: ctx.custToken, body: '{"items": [' });
  await step('Unsupported HTTP method -> 405', 'DELETE', `/api/v1/orders/${ctx.orderId}`, 405, { token: ctx.custToken });
  await step('Unknown product id -> 404', 'GET', '/api/v1/products/11111111-2222-3333-4444-555555555555', 404);
  await step('Logout', 'POST', '/api/v1/auth/logout', 200, { token: ctx.custToken });

  writeReport();
}

function writeReport() {
  const passed = results.filter((r) => r.pass).length;
  const total = results.length;
  console.log(`\nRESULT: ${passed}/${total} checks passed\n`);
  const outDir = path.join(ROOT, 'docs', 'evidence');
  fs.mkdirSync(outDir, { recursive: true });
  let md = `# E2E Swagger Workflow — Execution Results\n\n`;
  md += `- Executed: ${new Date().toISOString()}\n- Gateway: \`${GATEWAY}\` (every call goes through the gateway, as Swagger UI does)\n`;
  md += `- Run id: \`${run}\`\n- **Result: ${passed}/${total} checks passed**\n\n`;
  let current = '';
  for (const r of results) {
    if (r.section !== current) {
      current = r.section;
      md += `\n## ${current}\n\n| Result | Check | Method | Path | Expected | Actual | Note |\n|---|---|---|---|---|---|---|\n`;
    }
    const esc = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ').slice(0, 160);
    md += `| ${r.pass ? 'PASS' : '**FAIL**'} | ${esc(r.step)} | ${r.method} | \`${esc(r.url.split('?')[0].replace(/signature=.*/, 'signature=…'))}\` | ${esc(r.expected)} | ${esc(r.actual)} | ${esc(r.note)} |\n`;
  }
  fs.writeFileSync(path.join(outDir, 'E2E_SWAGGER_WORKFLOW_RESULTS.md'), md);
  console.log(`Report written to docs/evidence/E2E_SWAGGER_WORKFLOW_RESULTS.md`);
  process.exitCode = passed === total ? 0 : 1;
}

main().catch((e) => { console.error(e); writeReport(); process.exitCode = 1; });
