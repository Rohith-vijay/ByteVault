#!/usr/bin/env node
/**
 * Builds docs/DEMO_API_REQUESTS.md from a real run of tools/demo-requests.ps1 (logs/demo-run.jsonl):
 * for every step -> Swagger location, method + URL, auth, full request JSON, copy-paste PowerShell command,
 * and the actual JSON response returned by the server.
 * Usage: node tools/build-demo-doc.js   (services must be running so Swagger tags can be read)
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const GATEWAY = 'http://localhost:8080';
const lines = fs.readFileSync(path.join(ROOT, 'logs', 'demo-run.jsonl'), 'utf8').split(/\r?\n/).filter((l) => l.trim());
const records = lines.map((l) => JSON.parse(l.replace(/^\uFEFF/, '')));
const ctx = (records.find((r) => r.context) || { values: {} }).values;
const steps = records.filter((r) => !r.context);

// Run-specific values -> readable placeholders (longest first so tokens are replaced before shorter ids)
const placeholders = Object.entries(ctx).filter(([, v]) => v && String(v).length > 0)
  .sort((a, b) => String(b[1]).length - String(a[1]).length);
const anonymize = (s) => {
  if (s == null) return s;
  let out = String(s);
  for (const [k, v] of placeholders) {
    if (k === 'CATEGORY_ID') continue; // numeric ids are too short to replace safely in free text
    out = out.split(String(v)).join(`<${k}>`);
  }
  return out;
};
const shortJwt = (s) => s.replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, (t) => t.slice(0, 24) + '...<JWT>');
const SERVICE_ORDER = ['identity', 'product', 'order', 'cart', 'payment', 'fulfillment', 'notification'];
const DEFINITION = { identity: '1. Identity Service (Auth & Users)', product: '2. Product Service', order: '3. Order Service', cart: '4. Cart Service', payment: '5. Payment Service', fulfillment: '6. Fulfillment Service', notification: '7. Notification Service' };

function prettyJson(text, maxItems = 2) {
  if (text == null || text === '') return null;
  try {
    const trim = (v) => {
      if (Array.isArray(v)) {
        const head = v.slice(0, maxItems).map(trim);
        if (v.length > maxItems) head.push(`... ${v.length - maxItems} more item(s)`);
        return head;
      }
      if (v && typeof v === 'object') { const o = {}; for (const [k, x] of Object.entries(v)) o[k] = trim(x); return o; }
      return v;
    };
    return JSON.stringify(trim(JSON.parse(text)), null, 2);
  } catch { return text; }
}

async function swaggerIndex() {
  const idx = [];
  for (const svc of SERVICE_ORDER) {
    try {
      const spec = await (await fetch(`${GATEWAY}/v3/api-docs/${svc}-service`)).json();
      for (const [p, ops] of Object.entries(spec.paths || {})) {
        for (const [m, op] of Object.entries(ops)) {
          const re = new RegExp('^' + p.replace(/\{[^}]+\}/g, '[^/]+') + '$');
          idx.push({ svc, method: m.toUpperCase(), template: p, re, tag: (op.tags || [])[0] || '', params: (op.parameters || []).map((x) => `${x.name} (${x.in})`) });
        }
      }
    } catch { /* service down: location column stays generic */ }
  }
  return idx;
}

function psCommand(r, pathAnon, reqAnon) {
  const tokenVar = { ADMIN: '$ADMIN_TOKEN', ALICE: '$ALICE_TOKEN', BOB: '$BOB_TOKEN' }[r.auth];
  const headers = tokenVar ? ` -Headers @{ Authorization = "Bearer ${tokenVar}" }` : '';
  if (r.multipart) {
    return `curl.exe -X POST "${GATEWAY}${pathAnon}" -H "Authorization: Bearer ${tokenVar}" -F "file=@C:\\path\\to\\handbook.pdf"`;
  }
  const uri = `"${GATEWAY}${pathAnon.replace(/<([A-Z_]+)>/g, '$$$1')}"`;
  if (reqAnon) {
    const body = prettyJson(reqAnon).replace(/"<([A-Z_]+)>"/g, '"$$$1"');
    return `$body = @"\n${body}\n"@\nInvoke-RestMethod -Method ${r.method} -Uri ${uri} -ContentType "application/json" -Body $body${headers} | ConvertTo-Json -Depth 10`;
  }
  return `Invoke-RestMethod -Method ${r.method} -Uri ${uri}${headers} | ConvertTo-Json -Depth 10`;
}

(async () => {
  const idx = await swaggerIndex();
  const who = { ADMIN: 'ADMIN token (`admin@bytevault.com`)', ALICE: 'CUSTOMER token (Alice)', BOB: 'VENDOR token (Bob)', none: 'none (public)', TOKEN: 'user token' };
  let md = `# ByteVault — Complete API Demo: every request & response (JSON)

_Generated from a **real run** (\`tools/demo-requests.ps1\`, ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC). Every request went through the API Gateway, and every response below is what the server actually returned. Run-specific values are shown as placeholders such as \`<PRODUCT_ID>\`; use the values from your own responses. Long lists are cut to 2 items, and JWTs are shortened._

- **Swagger UI:** ${GATEWAY}/swagger-ui.html
- **Eureka:** http://localhost:8761
- **Every request goes to:** \`${GATEWAY}\` (the API Gateway)

## How to run a request in Swagger
1. Open **${GATEWAY}/swagger-ui.html**.
2. **Select a definition** (top right): pick the service from the step's **Swagger** line.
3. Expand the **section** (e.g. \`auth-controller\`), click the endpoint, then click **Try it out**.
4. Fill the path or query fields, paste the **Request JSON**, then click **Execute**.
5. For steps marked **Auth: … token**:
   1. Copy \`data.token\` from that user's login response.
   2. Click **Authorize**, paste the token (without \`Bearer\`), then click **Authorize** and **Close**.
   3. To switch user, click **Authorize → Logout** and paste the other token.
6. Leave the optional \`X-User-Id\` / \`X-User-Roles\` header fields empty.

## How to run the same request from PowerShell
Each step has a ready **PowerShell** command. Set these variables first from your own login responses:
\`\`\`powershell
$ADMIN_TOKEN = "<data.token from step 1>"
$ALICE_TOKEN = "<data.token from Alice's login>"
$BOB_TOKEN   = "<data.token from Bob's login>"
$PRODUCT_ID  = "<data.id from the create-product step>"
$ORDER_ID    = "<data.id from the create-order step>"
\`\`\`
Set the other \`$…\` variables the same way, when a step first returns them. PowerShell raises an error for 4xx responses; that's expected for the negative tests, and the status is shown in the error.

Or run **all steps automatically**:
\`\`\`powershell
powershell -ExecutionPolicy Bypass -File tools\\demo-requests.ps1
\`\`\`

---
`;
  let section = '';
  const sectionOf = (n) => (n <= 9 ? 'Part 1 — Registration & authentication' : n <= 11 ? 'Part 2 — Security' : n <= 16 ? 'Part 3 — Vendor onboarding & admin approval'
    : n <= 23 ? 'Part 4 — Category & product CRUD' : n <= 26 ? 'Part 5 — Cart' : n <= 28 ? 'Part 6 — Order' : n <= 31 ? 'Part 7 — Payment (Razorpay sandbox)'
    : n <= 35 ? 'Part 8 — Fulfillment & secure download' : 'Part 9 — Vendor earnings, admin, refund & logout');
  for (const r of steps) {
    const num = parseInt(r.title, 10);
    const sec = sectionOf(num);
    if (sec !== section) { section = sec; md += `\n## ${section}\n`; }
    const pathAnon = anonymize(r.path);
    const purePath = r.path.split('?')[0];
    const hit = idx.find((x) => x.method === r.method && x.re.test(purePath));
    const reqAnon = r.request ? anonymize(r.request) : null;
    const respAnon = r.response ? shortJwt(anonymize(r.response)) : null;
    md += `\n### ${r.title.replace(/\s*\(expect[^)]*\)/i, '')}\n\n`;
    md += `| | |\n|---|---|\n`;
    md += `| **Swagger** | ${hit ? `\`${DEFINITION[hit.svc]}\` → \`${hit.tag}\` → **${r.method}** \`${hit.template}\`` : (r.browser ? 'Open the `downloadUrl` from the previous step in a browser (not a Swagger call)' : '—')} |\n`;
    md += `| **Request** | \`${r.method} ${GATEWAY}${pathAnon}\` |\n`;
    md += `| **Auth** | ${who[r.auth] || r.auth} |\n`;
    if (hit && hit.params.length) md += `| **Path/query fields** | ${hit.params.filter((p) => !/X-User/.test(p)).join(', ') || '—'} |\n`;
    md += `| **Expected** | ${(r.title.match(/expect ([^)]*)/i) || [, String(r.status)])[1]} |\n`;
    md += `| **Actual status** | **${r.status}** |\n\n`;
    if (r.multipart) md += `**Request body:** \`multipart/form-data\`, field \`file\` = any PDF/TXT file (in Swagger, use **Choose File**).\n\n`;
    else if (reqAnon) md += `**Request JSON**\n\`\`\`json\n${prettyJson(reqAnon)}\n\`\`\`\n`;
    else md += `**Request JSON:** none (no request body)\n\n`;
    if (!r.browser) md += `**PowerShell**\n\`\`\`powershell\n${psCommand(r, pathAnon, reqAnon)}\n\`\`\`\n`;
    if (respAnon) md += `**Response JSON (actual)**\n\`\`\`json\n${prettyJson(respAnon)}\n\`\`\`\n`;
    else md += `**Response:** HTTP ${r.status}${r.multipart ? ' (file stored; product now has a downloadable asset)' : ''}\n`;
  }
  md += `\n---\n\n## Show the data in PostgreSQL (pgAdmin or \`psql -U postgres -h localhost -d <db>\`)

**identity_db**
\`\`\`sql
select username, role from auth_credentials order by created_at desc limit 5;
\`\`\`
**product_db**
\`\`\`sql
select name, status, price from products order by created_at desc limit 5;
\`\`\`
**order_db**: one order with many items
\`\`\`sql
select o.order_number, o.status, o.total_amount, count(i.id) items from orders o join order_items i on i.order_id = o.id group by o.id order by o.created_at desc limit 5;
\`\`\`
**order_db**: transactional outbox
\`\`\`sql
select event_type, status, retry_count from outbox_events order by created_at desc limit 5;
\`\`\`
**payment_db**: 90/10 vendor ledger
\`\`\`sql
select gross_amount, platform_fee, net_amount, refunded_amount, status from vendor_ledger order by created_at desc limit 5;
\`\`\`
**fulfillment_db**
\`\`\`sql
select status, count(*) from entitlements group by status;
\`\`\`
`;
  // never publish the real admin password from .env
  if (ctx.ADMIN_PASSWORD) md = md.split(ctx.ADMIN_PASSWORD).join('<ADMIN_PASSWORD from .env>');
  fs.writeFileSync(path.join(ROOT, 'docs', 'DEMO_API_REQUESTS.md'), md);
  console.log(`Wrote docs/DEMO_API_REQUESTS.md (${steps.length} steps)`);
})();
