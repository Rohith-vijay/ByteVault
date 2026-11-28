# ByteVault Media — Review 3 (Final Review) Readiness

Review 3 grades five rubrics at 10 marks each. This page maps each one to what is in the repository, lists what **you** still have to do, and gives the demo script.

---

## 1. Rubric → evidence

| # | Rubric (10-mark level) | What we show | Where |
|---|---|---|---|
| 1 | **Complete implementation:** modular architecture, working business features, DB integration, all major workflows | - 7 Spring Boot microservices behind a Spring Cloud Gateway, with Eureka discovery.<br>- 6 PostgreSQL databases, one per service.<br>- Full flow: vendor registration → admin approval → vendor publishes a product → customer buys it → payment → license + download → refund | `backend/`, `frontend/customer-portal/`, `docs/REVIEW_2_FRONTEND_DEMO.md` |
| 2 | **New feature, integrated and demonstrated end to end** | **Refunds**, partial and full:<br>- payment-service → order-service → fulfillment-service<br>- Each refund is idempotent<br>- A full refund cancels the order, revokes the license and reverses the vendor's ledger entry<br>- Admin UI and customer vault UI | `docs/ByteVault_Refund_Feature.pdf`, `docs/evidence/REFUND_FEATURE_RESULTS.md` |
| 3 | **Code quality, testing, validation** | - 343 JUnit/Mockito/Spring tests, 0 failures<br>- 184 live gateway checks<br>- Bean Validation, a global exception handler and a standard response envelope<br>- CI runs all of it on every push | `.github/workflows/ci.yml`, `docs/ByteVault_Swagger_Test_Report.pdf` |
| 4 | **Cloud deployment: Docker + AWS + Terraform/IaC + working URL** | - Multi-stage Dockerfiles<br>- One `docker compose up` brings up 12 containers<br>- Terraform provisions an AWS EC2 host, security group, Elastic IP and generated secrets, then boots the stack<br>- Public URL for the app, Swagger and Eureka | `backend/Dockerfile`, `frontend/customer-portal/Dockerfile`, `docker-compose.yml`, `infra/terraform/aws/`, `docs/evidence/DOCKER_DEPLOYMENT_RESULTS.md` |
| 5 | **Demo, GitHub, documentation, viva** | - GitHub repository with CI badge/runs<br>- Live URL<br>- README, architecture docs, technical brief PDF<br>- This page | `README.md`, `docs/` |

---

## 2. Deployment architecture

```
                 Internet
                    │
         ┌──────────┴───────────┐  AWS EC2 (t3.large, Ubuntu 24.04), provisioned by Terraform
         │  :80  nginx (frontend container)                                │
         │    /            → React SPA (static build)                      │
         │    /api, /swagger-ui, /v3/api-docs → api-gateway:8080          │
         │  :8761 Eureka dashboard                                          │
         │                                                                  │
         │  private Docker network "bytevault"                              │
         │   api-gateway ──(Eureka lookup, lb://)──► identity · product ×2  │
         │                                           cart · order · payment │
         │                                           fulfillment · notif.   │
         │   postgres:16 (6 databases, volume pgdata)                        │
         └──────────────────────────────────────────────────────────────────┘
```

- **One public origin:** nginx serves the SPA and proxies `/api` to the gateway, so the browser makes no cross-origin calls and the CORS rules stay strict.
- **Private by default:**
  - Postgres, the gateway and every service are reachable only inside the Docker network.
  - The gateway is also bound to `127.0.0.1:8080` on the host, for debugging.
  - Downstream services still reject any call without the gateway secret.
- **Secrets:**
  - Terraform generates the DB password, the JWT secret and the gateway secret (`random_password`) and writes them to `/opt/bytevault/.env` (mode 600) on the instance.
  - Nothing secret is committed.
- **Two product-service replicas** register in Eureka. The gateway load-balances between them and health-checks both.
- **Images:**
  - One parameterised `backend/Dockerfile` with two stages: a Maven build, then a JRE-alpine runtime running as a non-root user.
  - The build stage is shared, so the Maven reactor compiles once for all 9 images.

---

## 3. What you must do before the review

### A. Commit and push (needed: EC2 clones the branch from GitHub)
```powershell
git add -A
git commit -m "Review 3: Docker, Terraform AWS deployment, CI"
git push origin review2-final
```

### B. Try it locally with Docker (optional, about 10 min the first time)
Stop the local Maven stack first: it uses the same ports.
```powershell
docker compose up -d --build
docker compose ps
```
Open http://localhost, http://localhost/swagger-ui.html and http://localhost:8761. To stop: `docker compose down`. Add `-v` to also wipe the database.

### C. Deploy to AWS
1. Create an AWS account (the free tier is not enough: the stack needs a t3.large, about US$0.09/hour).
2. Create an access key for an IAM user.
3. Install the AWS CLI and run `aws configure`.
4. Run Terraform:
   ```powershell
   cd infra/terraform/aws
   copy terraform.tfvars.example terraform.tfvars   # optional: set key_name for SSH
   terraform init
   terraform plan
   terraform apply
   ```
5. Wait about **10–15 minutes**: the first boot builds every image on the instance.
6. Open the `app_url` output. Seed the demo data from your machine:
   ```powershell
   powershell -ExecutionPolicy Bypass -File tools\seed-demo.ps1 -GatewayUrl http://<EIP>
   ```
7. **After the review**, run `terraform destroy` to stop the billing.

If the URL does not answer after 15 minutes, set `key_name` and SSH in. Then check the bootstrap log and the containers:
```bash
sudo tail -f /var/log/bytevault-bootstrap.log
cd /opt/bytevault && sudo docker compose ps
```

### D. GitHub
- Make sure the repository is **public**, or give the reviewer access.
- Make sure the **Actions** tab shows the CI run as green.

---

## 4. Demo script (12–15 min)

1. **Infrastructure (2 min):**
   - Show `infra/terraform/aws/main.tf`: the security group, EC2, Elastic IP and `user_data`.
   - Show the `terraform apply` output with `app_url`.
   - Say: *"The whole environment is code. `terraform destroy` and `apply` rebuild it."*
2. **Containers (1 min):**
   - Show `docker-compose.yml`: 12 containers, and only ports 80 and 8761 are public.
   - Optionally, over SSH: `docker compose ps`, all services healthy.
3. **Discovery (1 min):** open `http://<EIP>:8761`. It lists 9 instances, with PRODUCT-SERVICE ×2.
4. **Application (6 min):** follow `docs/REVIEW_2_FRONTEND_DEMO.md` against the public URL:
   - vendor registers → admin approves → vendor publishes → customer buys → download
   - **refund** (partial, rejected over-refund, full) → the customer's license is revoked
5. **API (1 min):** open `http://<EIP>/swagger-ui.html`. Log in, click **Authorize**, then call `GET /api/v1/orders/my-orders`.
6. **Quality (2 min):**
   - Open GitHub → Actions → the latest CI run: tests, frontend build, Docker build and Terraform validate all green.
   - Mention the 343 tests and the 184 live checks.
7. **Viva:** your own module and contribution. See the questions below.

---

## 5. Viva questions on deployment

| Question | Answer |
|---|---|
| Why one EC2 host and not ECS/EKS? | - Cost and simplicity for a student budget: one t3.large runs all 12 containers.<br>- The images are standard, so moving to ECS Fargate or EKS means new Terraform resources, not code changes. |
| How do containers find each other? | - Docker's DNS resolves service names on the `bytevault` network.<br>- Each service registers in Eureka with its container name (`EUREKA_INSTANCE_HOSTNAME`).<br>- The gateway uses `lb://service-name`. |
| How are secrets handled? | - Terraform `random_password` generates them and `user_data` writes `.env` with mode 600.<br>- Compose refuses to start if they are missing (`${VAR:?}`).<br>- Nothing secret is in Git.<br>- Next step: AWS Secrets Manager or SSM Parameter Store. |
| Why multi-stage Docker builds? | - The build stage has the JDK and Maven; the runtime image is only a JRE on Alpine, running as a non-root user.<br>- That makes the images smaller and gives them less attack surface. |
| Why nginx in front? | - One origin for the SPA and the API, so no CORS.<br>- Gzip and caching for static files.<br>- The only public port. |
| What happens if a product instance dies? | - The gateway health-checks instances every 2 seconds and stops routing to the dead one.<br>- Eureka evicts it after 30 seconds.<br>- Docker restarts it (`restart: unless-stopped`). |
| How is the database set up? | - One `postgres:16` container with a persistent volume.<br>- An init script creates 6 databases, one per service.<br>- Hibernate creates the tables on first start.<br>- Production would use RDS. |
| What does CI do? | On every push:<br>- `mvn test`<br>- the frontend production build<br>- `docker compose build`<br>- `terraform fmt` and `validate` |
| Is it HTTPS? | - Not yet: the demo is HTTP on an Elastic IP.<br>- Next step: a domain plus an ACM certificate on an ALB, or Let's Encrypt on nginx. |

---

## 6. Honest limitations (say them before you are asked)

- **No HTTPS or domain:** the demo runs over HTTP.
- **Single host:** no autoscaling and no RDS.
- **Mail is off:** confirmation emails are logged, not sent, unless SMTP variables are set.
- **No vendor earnings page:** it is API only (Swagger `GET /api/v1/payments/vendor/earnings`).
- **No vendor file upload in the UI:** products created there serve a placeholder file. Products seeded by `seed-demo.ps1` have real PDF/ZIP files.
