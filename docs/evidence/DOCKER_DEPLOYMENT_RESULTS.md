# Docker deployment verification (29 Nov 2026)

`docker compose up -d --build` from the repository root, on Docker Desktop 29.8.2 (Windows, WSL2).
- These are the same images and Compose file that Terraform starts on AWS.
- All traffic below went through **nginx on port 80**, which is the path the public URL uses.

## Containers and discovery

- 12 containers came up:
  - `postgres` (healthy)
  - `discovery-server` (healthy)
  - `api-gateway`, `identity-service`, `product-service`, `product-service-2`, `cart-service`, `order-service`, `payment-service`, `fulfillment-service`, `notification-service`
  - `frontend` (nginx)
- Eureka (`http://localhost:8761/eureka/apps`) listed **9 instances, all UP**. They register by container name, and PRODUCT-SERVICE has 2 instances:
  ```
  api-gateway:api-gateway:8080            identity-service:identity-service:8081
  product-service:product-service:8084    product-service-2:product-service:8084
  cart-service:cart-service:8086          order-service:order-service:8087
  payment-service:payment-service:8091    fulfillment-service:fulfillment-service:8088
  notification-service:notification-service:8090
  ```
- Memory under load was about 2.7 GB in total: about 230–290 MiB per service (limit 512 MiB), Postgres 172 MiB, nginx 11 MiB.

## Live suites through http://localhost (nginx)

| Suite | Result | Notes |
|---|---|---|
| `tools/seed-demo.ps1 -GatewayUrl http://localhost` | OK | Admin, 2 vendors, 1 customer and 4 products with real PDF/ZIP files |
| `tools/edge-case-tests.js` | **65/65** | |
| `tools/refund-feature-tests.js` | **42/43** | The 1 miss is a direct call to `:8091`. That port is not published in Docker (stricter than local) |
| `tools/e2e-swagger-workflow.js` | **72/76** | The 4 misses are listed below; none is a functional failure |

The 4 e2e misses are all topology differences:
1. **Round robin counted by port 8084/8085:** both replicas listen on 8084 inside their own containers. The container logs show the balance instead: `product-service` handled 65 log lines, `product-service-2` handled 66.
2. **Direct calls to `:8087`, twice (one plain, one with a spoofed Referer):** the service ports are not reachable from outside the Docker network.
3. **"CORS preflight from allowed origin":** through nginx, a same-host Origin is removed because the request is same-origin. Called directly on the gateway (`127.0.0.1:8080`), the same preflight returns `200` with `Access-Control-Allow-Origin: http://localhost:5173`.

## Edge checks done by hand

| Check | Result |
|---|---|
| Same-origin `POST /api/v1/auth/login` (Origin = host) | 200 |
| Foreign-origin preflight (`Origin: https://evil.example`) | **403** |
| Foreign-origin POST | **403** |
| SPA deep link `/admin` | 200 (nginx falls back to `index.html`) |
| `/swagger-ui.html` | 200. The OpenAPI `servers[0]` is now `/`, so "Try it out" works on any host |
| Signed download through nginx | 200 (the link is now relative: `PUBLIC_BASE_URL=""`) |
| Browser: http://localhost/catalog | Catalog renders with 12 products |

## Unit and integration tests

- `mvn test` on all modules: **343 tests, 0 failures, 0 errors**.
- `npm run build`: succeeds.
- `terraform validate`: "Success! The configuration is valid."
