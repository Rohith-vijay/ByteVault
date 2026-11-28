#!/usr/bin/env node
/**
 * Refund feature: live verification through the API Gateway (the same calls Swagger makes).
 *
 *   node tools\refund-feature-tests.js
 *
 * Builds a paid order from scratch (customer, approved vendor, product, order, payment, entitlement), then checks:
 * security (401/403), validation (400), the refund-of-unpaid-order rule (404), over-refund (400), a partial refund
 * (order stays PAID, download still works, vendor ledger partially reversed), idempotent replay, the final refund of
 * the remainder (order CANCELLED, download revoked, ledger REFUNDED) and that nothing more can be refunded.
 * It also leaves one PAID, un-refunded order behind so the refund can be shown live in the admin frontend.
 * Results: docs/evidence/REFUND_FEATURE_RESULTS.md
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const GATEWAY = process.env.GATEWAY_URL || 'http://localhost:8080';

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
const ctx = {};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const data = (r) => (r && r.json && r.json.data !== undefined ? r.json.data : r && r.json);
const list = (r) => { const d = data(r); return Array.isArray(d) ? d : (Array.isArray(d?.content) ? d.content : []); };

function record(step, method, url, expected, actual, pass, note = '') {
  results.push({ step, method, url: url.replace(GATEWAY, ''), expected, actual, pass, note });
  console.log(`  [${pass ? 'PASS' : 'FAIL'}] ${step.padEnd(66)} ${String(actual).padEnd(5)} ${note}`);
}

async function call(method, url, { token, body } = {}) {
  const h = {};
  if (token) h.Authorization = `Bearer ${token}`;
  if (body !== undefined) h['Content-Type'] = 'application/json';
  const res = await fetch(url, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* non-JSON */ }
  return { status: res.status, json, text };
}

async function step(name, method, p, expected, opts = {}, check) {
  const url = p.startsWith('http') ? p : GATEWAY + p;
  const r = await call(method, url, opts).catch((e) => ({ status: 0, json: null, text: e.message }));
  const exp = [].concat(expected);
  let pass = exp.includes(r.status);
  let note = '';
  if (pass && check) { const c = check(r); if (c !== true) { pass = false; note = typeof c === 'string' ? c : 'assertion failed'; } }
  if (!pass && !note) note = (r.json && r.json.message) || r.text.slice(0, 120);
  if (pass && !note && r.json?.message && r.status >= 400) note = r.json.message;
  record(name, method, url, exp.join('/'), r.status, pass, note);
  return r;
}

async function waitFor(fn, tries = 20, ms = 2000) {
  for (let i = 0; i < tries; i++) { if (await fn()) return true; await sleep(ms); }
  return false;
}

/** customer buys the product and pays; returns { orderId, total } once the order is PAID and entitled */
async function buyAndPay(token, userId, email, productId, label) {
  await call('POST', `${GATEWAY}/api/v1/cart/items`, { token, body: { productId, quantity: 1 } });
  let r = await step(`${label}: create order`, 'POST', '/api/v1/orders', 200,
    { token, body: { items: [{ productId, quantity: 1 }], customerEmail: email, customerName: 'Refund Demo Customer' } });
  const orderId = data(r)?.id; const total = data(r)?.totalAmount;
  r = await step(`${label}: create Razorpay order`, 'POST', '/api/v1/payments/create-order', 200,
    { token, body: { amount: total, currency: 'INR', receipt: orderId } });
  await step(`${label}: verify payment`, 'POST', '/api/v1/payments/verify', 200,
    { token, body: { razorpayOrderId: data(r)?.orderId, razorpayPaymentId: `pay_${label.replace(/\W/g, '')}_${run}`, razorpaySignature: 'sandbox', dbOrderId: orderId, userId, amount: total, productIds: [productId] } },
    (x) => data(x)?.status === 'SUCCESS' || `status=${data(x)?.status}`);
  const paid = await waitFor(async () => data(await call('GET', `${GATEWAY}/api/v1/orders/${orderId}`, { token }))?.status === 'PAID', 15);
  record(`${label}: order is PAID`, 'GET', `/api/v1/orders/${orderId}`, 'PAID', paid ? 'PAID' : 'no', paid);
  return { orderId, total };
}

const canDownload = async (token, productId) => (await call('GET', `${GATEWAY}/api/v1/downloads/${productId}`, { token })).status === 200;
const txFor = async (adminToken, orderId) => list(await call('GET', `${GATEWAY}/api/v1/payments/admin/all`, { token: adminToken }))
  .filter((t) => t.orderId === orderId && t.status !== 'PENDING' && t.status !== 'FAILED')[0];
const ledgerFor = async (vendToken, orderId) => (data(await call('GET', `${GATEWAY}/api/v1/payments/vendor/earnings`, { token: vendToken }))?.ledgerEntries || [])
  .find((e) => e.orderId === orderId);

async function main() {
  console.log(`\nRefund feature verification (gateway ${GATEWAY}, run ${run})\n`);

  // ---------------------------------------------------------------- setup
  console.log('Setup: customer, approved vendor, product, paid order');
  const custEmail = `refund.customer.${run}@example.com`;
  let r = await step('Register CUSTOMER', 'POST', '/api/v1/auth/register', 200,
    { body: { email: custEmail, password: 'Customer@123', fullName: 'Refund Demo Customer', role: 'CUSTOMER' } });
  ctx.custToken = data(r)?.token; ctx.custId = data(r)?.userId;
  const vendEmail = `refund.vendor.${run}@example.com`;
  r = await step('Register VENDOR', 'POST', '/api/v1/auth/register', 200,
    { body: { email: vendEmail, password: 'Vendor@123', fullName: 'Refund Demo Vendor', role: 'VENDOR', storeName: `Refund Store ${run}`, storeDescription: 'Refund demo', supportEmail: vendEmail } });
  ctx.vendToken = data(r)?.token; ctx.vendId = data(r)?.userId;
  r = await step('Login ADMIN', 'POST', '/api/v1/auth/login', 200, { body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } },
    (x) => data(x)?.role === 'ADMIN' || 'not admin');
  ctx.adminToken = data(r)?.token;
  r = await call('GET', `${GATEWAY}/api/v1/admin/vendors/pending`, { token: ctx.adminToken });
  const profile = list(r).find((p) => p.email === vendEmail || p.userId === ctx.vendId);
  await step('ADMIN approves vendor', 'POST', `/api/v1/admin/vendors/${profile?.id}/approve`, 200, { token: ctx.adminToken });
  // vendor token must be re-issued so the gateway sees the approved status
  r = await call('POST', `${GATEWAY}/api/v1/auth/login`, { body: { email: vendEmail, password: 'Vendor@123' } });
  ctx.vendToken = data(r)?.token || ctx.vendToken;
  r = await step('VENDOR publishes a DIGITAL product (Rs 199)', 'POST', '/api/v1/products/vendor?publish=true', 201,
    { token: ctx.vendToken, body: { name: `Refund Demo eBook ${run}`, description: 'Product used for the refund demo', price: 199.0, currency: 'INR', productType: 'DIGITAL', tags: 'refund,demo' } });
  ctx.productId = data(r)?.id;
  const form = new FormData();
  form.append('file', new Blob([`ByteVault refund demo asset ${run}\n`], { type: 'text/plain' }), `refund-${run}.txt`);
  await fetch(`${GATEWAY}/api/v1/products/${ctx.productId}/assets`, { method: 'POST', headers: { Authorization: `Bearer ${ctx.adminToken}` }, body: form });

  const o1 = await buyAndPay(ctx.custToken, ctx.custId, custEmail, ctx.productId, 'Order A');
  const entitled = await waitFor(() => canDownload(ctx.custToken, ctx.productId), 20, 3000);
  record('Order A: customer can download (entitlement ACTIVE)', 'GET', `/api/v1/downloads/${ctx.productId}`, 200, entitled ? 200 : 'no', entitled);
  const ledger0 = await waitFor(async () => !!(await ledgerFor(ctx.vendToken, o1.orderId)), 10);
  const l0 = await ledgerFor(ctx.vendToken, o1.orderId);
  record('Order A: vendor ledger credited 90% (gross 199, net 179.10)', 'GET', '/api/v1/payments/vendor/earnings', '179.10',
    l0 ? Number(l0.netAmount).toFixed(2) : 'none', ledger0 && Number(l0.netAmount).toFixed(2) === '179.10');

  // ---------------------------------------------------------------- security
  console.log('\n1. Security');
  const refundBody = { orderId: o1.orderId, amount: 50, reason: 'security check' };
  await step('No token -> 401', 'POST', '/api/v1/payments/refund', 401, { body: refundBody });
  await step('CUSTOMER cannot refund (even own order) -> 403', 'POST', '/api/v1/payments/refund', 403, { token: ctx.custToken, body: refundBody });
  await step('VENDOR cannot refund -> 403', 'POST', '/api/v1/payments/refund', 403, { token: ctx.vendToken, body: refundBody });
  await step('CUSTOMER cannot list all payments -> 403', 'GET', '/api/v1/payments/admin/all', 403, { token: ctx.custToken });
  await step('Direct call to payment-service :8091 (bypass gateway) -> 403', 'POST', 'http://localhost:8091/api/v1/payments/refund', 403, { body: refundBody });

  // ---------------------------------------------------------------- validation
  console.log('\n2. Validation & business rules');
  const T = '/api/v1/payments/refund'; const A = { token: ctx.adminToken };
  await step('Missing orderId -> 400', 'POST', T, 400, { ...A, body: { amount: 10 } });
  await step('Missing amount -> 400', 'POST', T, 400, { ...A, body: { orderId: o1.orderId } });
  await step('Amount 0 -> 400', 'POST', T, 400, { ...A, body: { orderId: o1.orderId, amount: 0 } });
  await step('Negative amount -> 400', 'POST', T, 400, { ...A, body: { orderId: o1.orderId, amount: -5 } });
  await step('Malformed orderId -> 400', 'POST', T, 400, { ...A, body: { orderId: 'not-a-uuid', amount: 5 } });
  await step('Unknown order (never paid) -> 404', 'POST', T, 404, { ...A, body: { orderId: '00000000-0000-0000-0000-000000000000', amount: 5 } });
  r = await call('POST', `${GATEWAY}/api/v1/orders`, { token: ctx.custToken, body: { items: [{ productId: ctx.productId, quantity: 1 }], customerEmail: custEmail } });
  await step('Real but UNPAID order -> 404 (no phantom refund)', 'POST', T, 404, { ...A, body: { orderId: data(r)?.id, amount: 5 } });
  await step('Refund more than paid (200 > 199) -> 400', 'POST', T, 400, { ...A, body: { orderId: o1.orderId, amount: 200 } });

  // ---------------------------------------------------------------- partial refund
  console.log('\n3. Partial refund (Rs 50 of 199)');
  const key1 = `refund-partial-${run}`;
  r = await step('ADMIN partial refund Rs 50 -> 200', 'POST', T, 200,
    { ...A, body: { orderId: o1.orderId, amount: 50, reason: 'Customer reported a broken chapter', idempotencyKey: key1 } },
    (x) => (data(x)?.status === 'SUCCESS' && Number(data(x)?.amount) === 50) || JSON.stringify(data(x)));
  const refundId1 = data(r)?.refundId;
  r = await step('Idempotent replay (same key) -> same refund, not applied twice', 'POST', T, 200,
    { ...A, body: { orderId: o1.orderId, amount: 50, reason: 'double click', idempotencyKey: key1 } },
    (x) => data(x)?.refundId === refundId1 || 'different refundId');
  let tx = await txFor(ctx.adminToken, o1.orderId);
  record('Payment status PARTIALLY_REFUNDED', 'GET', '/api/v1/payments/admin/all', 'PARTIALLY_REFUNDED', tx?.status, tx?.status === 'PARTIALLY_REFUNDED');
  r = await call('GET', `${GATEWAY}/api/v1/orders/${o1.orderId}`, { token: ctx.custToken });
  record('Order stays PAID after a partial refund', 'GET', `/api/v1/orders/${o1.orderId}`, 'PAID', data(r)?.status, data(r)?.status === 'PAID');
  const stillDl = await canDownload(ctx.custToken, ctx.productId);
  record('Customer can still download after a partial refund', 'GET', `/api/v1/downloads/${ctx.productId}`, 200, stillDl ? 200 : 'denied', stillDl);
  // The ledger stores refundedAmount in GROSS terms (50) and recomputes the 90/10 split on what is left:
  // net = 90% of (199 - 50) = 134.10 -> the vendor gives back 45, the platform fee shrinks by 5.
  let l1 = await ledgerFor(ctx.vendToken, o1.orderId);
  const earn1 = data(await call('GET', `${GATEWAY}/api/v1/payments/vendor/earnings`, { token: ctx.vendToken }));
  record('Vendor ledger PARTIALLY_REFUNDED: refunded 50, vendor net now 134.10 (90% of 149)', 'GET', '/api/v1/payments/vendor/earnings', '50.00 / 134.10',
    l1 ? `${Number(l1.refundedAmount).toFixed(2)} / ${Number(earn1?.netEarnings).toFixed(2)}` : 'none',
    !!l1 && l1.status === 'PARTIALLY_REFUNDED' && Number(l1.refundedAmount).toFixed(2) === '50.00' && Number(earn1?.netEarnings).toFixed(2) === '134.10');
  await step('Remaining is 149: refund 150 -> 400 (cumulative > paid)', 'POST', T, 400, { ...A, body: { orderId: o1.orderId, amount: 150 } });

  // ---------------------------------------------------------------- full refund of remainder
  console.log('\n4. Final refund of the remaining Rs 149');
  await step('ADMIN refunds remaining Rs 149 -> 200', 'POST', T, 200,
    { ...A, body: { orderId: o1.orderId, amount: 149, reason: 'Customer asked for full refund', idempotencyKey: `refund-final-${run}` } });
  tx = await txFor(ctx.adminToken, o1.orderId);
  record('Payment status REFUNDED', 'GET', '/api/v1/payments/admin/all', 'REFUNDED', tx?.status, tx?.status === 'REFUNDED');
  const cancelled = await waitFor(async () => data(await call('GET', `${GATEWAY}/api/v1/orders/${o1.orderId}`, { token: ctx.custToken }))?.status === 'CANCELLED', 10);
  record('Order moved to CANCELLED (payment -> order Feign call)', 'GET', `/api/v1/orders/${o1.orderId}`, 'CANCELLED', cancelled ? 'CANCELLED' : 'no', cancelled);
  const revoked = await waitFor(async () => !(await canDownload(ctx.custToken, ctx.productId)), 10);
  record('Download access revoked (order -> fulfillment)', 'GET', `/api/v1/downloads/${ctx.productId}`, '403', revoked ? 'denied' : 'allowed', revoked);
  l1 = await ledgerFor(ctx.vendToken, o1.orderId);
  record('Vendor ledger entry REFUNDED (vendor share reversed)', 'GET', '/api/v1/payments/vendor/earnings', 'REFUNDED', l1?.status, l1?.status === 'REFUNDED');
  await step('Refund again after full refund -> 400 (already refunded)', 'POST', T, 400, { ...A, body: { orderId: o1.orderId, amount: 1 } });
  await step('Customer still sees the order (history kept)', 'GET', `/api/v1/orders/${o1.orderId}`, 200, { token: ctx.custToken });

  // ---------------------------------------------------------------- leave a paid order for the frontend demo
  console.log('\n5. Paid order left for the live frontend demo');
  const o2 = await buyAndPay(ctx.custToken, ctx.custId, custEmail, ctx.productId, 'Order B (frontend demo)');
  await step('Customer cannot cancel a PAID order (must be refunded) -> 400', 'POST', `/api/v1/orders/${o2.orderId}/cancel`, 400, { token: ctx.custToken });

  // ---------------------------------------------------------------- report
  const passed = results.filter((x) => x.pass).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  console.log(`\nFrontend demo order ready: ${o2.orderId} (Rs ${o2.total}) bought by ${custEmail}  (password Customer@123)`);
  const md = [
    '# Refund feature: live verification results', '',
    `_Run \`${run}\` on ${new Date().toISOString()} through the API Gateway (${GATEWAY}). Command: \`node tools\\refund-feature-tests.js\`_`, '',
    `**${passed}/${results.length} checks passed.**`, '',
    '| # | Check | Method | Endpoint | Expected | Actual | Result | Note |', '|---|---|---|---|---|---|---|---|',
    ...results.map((x, i) => `| ${i + 1} | ${x.step} | ${x.method} | \`${x.url}\` | ${x.expected} | ${x.actual} | ${x.pass ? 'PASS' : '**FAIL**'} | ${String(x.note).replace(/\|/g, '/').slice(0, 110)} |`),
    '', `Paid order left for the frontend demo: \`${o2.orderId}\` (customer \`${custEmail}\`, test password \`Customer@123\`).`, ''
  ].join('\n');
  fs.mkdirSync(path.join(ROOT, 'docs', 'evidence'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'docs', 'evidence', 'REFUND_FEATURE_RESULTS.md'), md);
  process.exitCode = passed === results.length ? 0 : 1;
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
