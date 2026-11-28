# ByteVault E-Commerce Platform - Automated Startup Script
# Starts Eureka Discovery Server, API Gateway, and Microservices

$ErrorActionPreference = "Continue"
$projectRoot = "D:\ProductManagementSystem"
Set-Location $projectRoot

# Load secrets from the git-ignored .env file (never hardcode credentials in scripts)
$envFile = Join-Path $projectRoot ".env"
if (Test-Path $envFile) {
    Get-Content $envFile | ForEach-Object {
        if ($_ -match '^\s*([^#=]+?)\s*=\s*(.*)$') {
            [Environment]::SetEnvironmentVariable($matches[1], $matches[2].Trim('"').Trim("'"), "Process")
        }
    }
} else {
    Write-Warning ".env not found at $envFile - copy .env.example to .env and set DB_PASSWORD"
}
if (-not $env:DB_USER) { $env:DB_USER = "postgres" }
if (-not $env:CART_DB_USER) { $env:CART_DB_USER = "postgres" }

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "      Starting ByteVault Microservices Platform           " -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

# 1. Discovery Server (Port 8761)
Write-Host "`n[1/4] Starting Discovery Server (Eureka) on port 8761..." -ForegroundColor Yellow
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$projectRoot'; mvn -f backend/pom.xml spring-boot:run -pl discovery-server" -WindowStyle Minimized

Write-Host "Waiting 12 seconds for Eureka Discovery Server to initialize..." -ForegroundColor Gray
Start-Sleep -Seconds 12

# 2. Config Server (Port 8888)
Write-Host "`n[2/4] Starting Config Server on port 8888..." -ForegroundColor Yellow
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$projectRoot'; mvn -f backend/pom.xml spring-boot:run -pl config-server" -WindowStyle Minimized

Write-Host "Waiting 8 seconds for Config Server..." -ForegroundColor Gray
Start-Sleep -Seconds 8

# 3. Core Domain Microservices
$services = @("identity-service", "product-service", "cart-service", "order-service", "payment-service", "fulfillment-service", "inventory-service", "shipping-service", "notification-service", "support-service", "warehouse-service")

Write-Host "`n[3/4] Launching Domain Microservices in parallel..." -ForegroundColor Yellow
foreach ($svc in $services) {
    Write-Host "  -> Launching $svc..." -ForegroundColor Green
    Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$projectRoot'; mvn -f backend/pom.xml spring-boot:run -pl $svc" -WindowStyle Minimized
    Start-Sleep -Seconds 2
}

Write-Host "Waiting 15 seconds for domain services to register with Eureka..." -ForegroundColor Gray
Start-Sleep -Seconds 15

# 4. API Gateway (Port 8080)
Write-Host "`n[4/4] Starting API Gateway on port 8080..." -ForegroundColor Yellow
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$projectRoot'; mvn -f backend/pom.xml spring-boot:run -pl api-gateway" -WindowStyle Normal

Write-Host "`n==========================================================" -ForegroundColor Cyan
Write-Host "  ByteVault Platform Online! Access Endpoints Below:      " -ForegroundColor Green
Write-Host "  - Eureka Registry:  http://localhost:8761               " -ForegroundColor White
Write-Host "  - Aggregated Swagger: http://localhost:8080/swagger-ui.html" -ForegroundColor White
Write-Host "==========================================================" -ForegroundColor Cyan
