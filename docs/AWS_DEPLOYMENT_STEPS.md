# Deploy ByteVault to AWS: step by step (about 60–75 minutes)

**What you get:** one EC2 server (t3.large, Mumbai) running all 12 Docker containers, plus a public URL for the app, Swagger and Eureka.
**Cost:** about US$0.09 per hour. Run `terraform destroy` after the review (step 8).

| Step | Time |
|---|---|
| 0. Push the code to GitHub | 1 min |
| 1. AWS account | 10–20 min (needs a card and phone OTP) |
| 2. Access key | 5 min |
| 3. AWS CLI | 5 min |
| 4. `terraform apply` | 3 min |
| 5. Wait for the server to build | 12–20 min |
| 6. Seed demo data and check | 10 min |
| 7. Demo | |

---

## Step 0: the code must be on GitHub
The server runs `git clone` on the `review2-final` branch, so everything must be pushed first.
```powershell
cd D:\ProductManagementSystem
```
```powershell
git push bytevault refs/heads/review2-final:refs/heads/review2-final
```
Check that `git status -sb` shows **no** `[ahead N]`.

---

## Step 1: AWS account (skip if you already have one)
1. Go to https://aws.amazon.com and click **Create an AWS Account** (top right).
2. Enter your email, an account name (`ByteVault`) and a password.
3. Choose **Personal**, then fill in your address.
4. Enter your debit or credit card. AWS charges ₹2 to verify it, and refunds it.
5. Verify your phone with the OTP, choose the **Basic support – Free** plan, and click **Complete sign up**.
6. Sign in to the **Console** as the **Root user**.
7. In the top-right region menu, select **Asia Pacific (Mumbai) ap-south-1**.

> A new account can take a few minutes to activate. If EC2 says "pending verification", wait 5–10 minutes.

---

## Step 2: create an access key for Terraform
1. In the top search bar, type **IAM** and open it.
2. Left menu → **Users** → **Create user**.
   - User name: `terraform-deployer` → **Next**.
   - **Attach policies directly** → search for `AmazonEC2FullAccess` → tick it → **Next** → **Create user**.
3. Click the new user, then open the **Security credentials** tab → **Create access key**.
   - Choose **Command Line Interface (CLI)** → tick the confirmation → **Next** → **Create access key**.
   - Click **Download .csv file**. Keep it private and never commit it.

---

## Step 3: install and configure the AWS CLI
```powershell
winget install -e --id Amazon.AWSCLI
```
(Or download and run https://awscli.amazonaws.com/AWSCLIV2.msi.) **Close and reopen PowerShell**, then run:
```powershell
aws configure
```
Answer the prompts:
- AWS Access Key ID: *(from the .csv)*
- AWS Secret Access Key: *(from the .csv)*
- Default region name: `ap-south-1`
- Default output format: `json`

Check that it works. It should print your account number:
```powershell
aws sts get-caller-identity
```

---

## Step 4: run Terraform
```powershell
cd D:\ProductManagementSystem\infra\terraform\aws
```
```powershell
terraform init
```
```powershell
terraform apply
```
Terraform shows a plan: 3 random passwords, a security group, an Elastic IP, the EC2 instance and an association. Type **`yes`**.

When it finishes, it prints:
```
app_url     = "http://13.x.x.x"
swagger_url = "http://13.x.x.x/swagger-ui.html"
eureka_url  = "http://13.x.x.x:8761"
```
**Write the IP down.** You can show the outputs again at any time with `terraform output`.

---

## Step 5: wait for the first boot (12–20 minutes)
The server installs Docker, clones the repo, builds all 10 images and starts them. Check progress with:
```powershell
$ip = (terraform output -raw app_url) -replace 'http://',''; while ($true) { try { $r = Invoke-WebRequest "http://${ip}:8761" -UseBasicParsing -TimeoutSec 5; "$(Get-Date -f T) Eureka UP"; break } catch { "$(Get-Date -f T) still building..."; Start-Sleep 30 } }
```
Once Eureka is up, give the services another 2–3 minutes to register. Then open **`eureka_url`**. You should see **9 instances UP**: API-GATEWAY, IDENTITY, PRODUCT ×2, CART, ORDER, PAYMENT, FULFILLMENT and NOTIFICATION.

If it's still not up after 25 minutes:
1. AWS Console → **EC2** → **Instances** → `bytevault` → check that it's **Running** with **2/2 checks passed**.
2. **Actions** → **Monitor and troubleshoot** → **Get system log** shows whether boot failed.
3. To see the full build log, you need SSH. Re-run Terraform with a key pair:
   - Create one under EC2 → Key pairs.
   - Set `key_name` and `ssh_cidr` (your IP/32) in `terraform.tfvars`, then run `terraform apply`.
   - Then run `ssh -i your-key.pem ubuntu@IP` followed by `sudo tail -f /var/log/bytevault-bootstrap.log`.

---

## Step 6: seed demo data and verify (the cloud database starts empty)
```powershell
cd D:\ProductManagementSystem
```
```powershell
$ip = (terraform -chdir=infra\terraform\aws output -raw app_url)
```
```powershell
powershell -File tools\seed-demo.ps1 -GatewayUrl $ip
```
Run the test suites against the cloud:
```powershell
$env:GATEWAY_URL = $ip; node tools\refund-feature-tests.js
```
```powershell
$env:GATEWAY_URL = $ip; $env:EUREKA_URL = "${ip}:8761"; node tools\e2e-swagger-workflow.js
```
**Expected exceptions:** the "Direct call to … :8087 / :8081 / :8091" checks call `localhost`, not AWS, so ignore them. On AWS those ports aren't even open to the internet, which is stronger protection than a 403.

Check in the browser:
- **app_url**: the storefront loads. **Sign In** → **⚡ Admin** → **Sign In to Platform** → `/admin` → **Payments & Refunds**.
- **swagger_url**: the definitions dropdown lists all 7 services, and `POST /api/v1/auth/login` works.

---

## Step 7: demo script (cloud)
1. **Show the infrastructure:**
   - `infra/terraform/aws/main.tf` provisions EC2, a security group, an Elastic IP and secrets generated with `random_password`.
   - `docker-compose.yml` runs 12 containers.
   - `backend/Dockerfile` is a multi-stage build that runs as a non-root user.
   - The **GitHub Actions** run is green.
2. **AWS Console** → EC2 → the running `bytevault` instance → **Security** tab: only ports 80 and 8761 are open.
3. **Eureka** (`:8761`): 9 instances, including 2 product replicas.
4. **Swagger** on the public URL: login → Authorize → protected calls → refund (see `REFUND_FEATURE_DEMO.md`).
5. **Frontend** on the public URL: customer buys → admin refunds → customer sees CANCELLED and the license revoked.

---

## Step 8: after the review, stop the charges
```powershell
cd D:\ProductManagementSystem\infra\terraform\aws
```
```powershell
terraform destroy
```
Type **`yes`**. This deletes the instance, the IP and the security group. Optionally, delete the `terraform-deployer` access key in IAM too.

---

## Quick fixes
| Problem | Fix |
|---|---|
| `terraform apply`: `InvalidClientTokenId` / `AuthFailure` | Run `aws configure` again with the key from the .csv |
| `VcpuLimitExceeded` / `PendingVerification` | The new account isn't fully active yet: wait 10 minutes and run `terraform apply` again |
| Site loads, but Eureka shows fewer than 9 instances | Wait 2–3 more minutes. Services start after Postgres and Eureka are healthy |
| `502 Bad Gateway` from nginx | The gateway is still starting: wait 1–2 minutes |
| Any service you need to restart | (SSH) `cd /opt/bytevault && sudo docker compose restart <service>` |
| You pushed a fix after deploying | (SSH) `cd /opt/bytevault && sudo git pull && sudo docker compose up -d --build` |
