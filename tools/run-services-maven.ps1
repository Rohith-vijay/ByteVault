<#
.SYNOPSIS
  Starts the ByteVault microservices with plain Maven (mvn spring-boot:run), in dependency order.

.DESCRIPTION
  - Loads secrets (DB_PASSWORD, JWT_SECRET, GATEWAY_SECRET, ...) from the git-ignored .env file.
  - Starts each service in its own background process and waits until its port is listening.
  - Caps JVM memory so ~10 services fit on a 16 GB laptop (uncapped JVMs crash; see hs_err_pid*.log).
  - Logs go to logs\mvn-<service>.log

  Prerequisite (once, or after code changes):  mvn -f backend\pom.xml install -DskipTests

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File tools\run-services-maven.ps1
  powershell -ExecutionPolicy Bypass -File tools\run-services-maven.ps1 -IncludePhysical
  powershell -ExecutionPolicy Bypass -File tools\run-services-maven.ps1 -Only identity-service
#>
param(
    [switch]$IncludePhysical,       # also start inventory / shipping / warehouse / support (disabled by digital-only policy)
    [string[]]$Only = @(),          # start only these module names
    [switch]$ProductReplica,        # also start a 2nd product-service instance on :8085 (gateway lb:// load-balancing demo)
    [int]$StartupTimeoutSec = 180
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$pom = Join-Path $root "backend\pom.xml"
$logs = Join-Path $root "logs"
New-Item -ItemType Directory -Force $logs | Out-Null

# 1. Load .env into this process (child processes inherit it)
$envFile = Join-Path $root ".env"
if (Test-Path $envFile) {
    Get-Content $envFile | ForEach-Object {
        if ($_ -match '^\s*([^#=]+?)\s*=\s*(.*)$') {
            [Environment]::SetEnvironmentVariable($matches[1], $matches[2].Trim().Trim('"').Trim("'"), "Process")
        }
    }
} else {
    Write-Warning ".env not found - copy .env.example to .env and set DB_PASSWORD, JWT_SECRET, GATEWAY_SECRET"
}

# Keep the Maven launcher JVM itself small. The forked application JVM's flags (heap caps and the
# jdk.net.unixdomain.tmpdir fix) come from spring-boot-maven-plugin <jvmArguments> in backend/pom.xml.
$env:MAVEN_OPTS = "-Xmx160m -XX:TieredStopAtLevel=1 -XX:+UseSerialGC"

# Order matters: registry first, gateway last
$services = @(
    @{ Module = "discovery-server";     Port = 8761 },
    @{ Module = "identity-service";     Port = 8081 },
    @{ Module = "product-service";      Port = 8084 },
    @{ Module = "cart-service";         Port = 8086 },
    @{ Module = "order-service";        Port = 8087 },
    @{ Module = "payment-service";      Port = 8091 },
    @{ Module = "fulfillment-service";  Port = 8088 },
    @{ Module = "notification-service"; Port = 8090 }
)
if ($ProductReplica) {
    if ($IncludePhysical) { throw "-ProductReplica uses :8085, which inventory-service also uses; do not combine with -IncludePhysical" }
    # Same module, different port -> Eureka registers a 2nd PRODUCT-SERVICE instance (instance id = host:app:port)
    $services += @{ Module = "product-service"; Name = "product-service-2"; Port = 8085; Args = "--server.port=8085" }
}
if ($IncludePhysical) {
    $services += @(
        @{ Module = "inventory-service";  Port = 8085 },
        @{ Module = "shipping-service";   Port = 8089 },
        @{ Module = "warehouse-service";  Port = 8092 },
        @{ Module = "support-service";    Port = 8093 }
    )
}
$services += @{ Module = "api-gateway"; Port = 8080 }
if ($Only.Count -gt 0) { $services = $services | Where-Object { $Only -contains $_.Module } }

function Test-Port([int]$port) {
    try { $c = New-Object Net.Sockets.TcpClient; $c.Connect("127.0.0.1", $port); $c.Close(); return $true } catch { return $false }
}

foreach ($svc in $services) {
    $module = $svc.Module; $port = $svc.Port
    $name = if ($svc.Name) { $svc.Name } else { $module }
    if (Test-Port $port) { Write-Host "[SKIP]  $name already listening on :$port" -ForegroundColor DarkYellow; continue }

    $log = Join-Path $logs "mvn-$name.log"
    $runArgs = if ($svc.Args) { " `"-Dspring-boot.run.arguments=$($svc.Args)`"" } else { "" }
    $cmd = "mvn -B -f `"$pom`" -pl $module spring-boot:run$runArgs > `"$log`" 2>&1"
    Write-Host "[START] $name on :$port  (log: logs\mvn-$name.log)" -ForegroundColor Cyan
    Start-Process -FilePath "cmd.exe" -ArgumentList "/c", $cmd -WindowStyle Hidden | Out-Null

    # Ready = Spring logged "Started <X>Application"; failed = Maven reported BUILD FAILURE
    $deadline = (Get-Date).AddSeconds($StartupTimeoutSec)
    $state = "WAIT"
    while ($state -eq "WAIT") {
        Start-Sleep -Seconds 2
        $text = if (Test-Path $log) { Get-Content $log -Raw -ErrorAction SilentlyContinue } else { "" }
        if ($text -match "Started \w+Application in") { $state = "UP" }
        elseif ($text -match "BUILD FAILURE|APPLICATION FAILED TO START") { $state = "FAIL" }
        elseif ((Get-Date) -gt $deadline) { $state = "TIMEOUT" }
    }
    switch ($state) {
        "UP"      { Write-Host "[UP]    $name on :$port" -ForegroundColor Green }
        "FAIL"    { Write-Host "[FAIL]  $name failed to start - see $log" -ForegroundColor Red }
        "TIMEOUT" { Write-Host "[FAIL]  $name not ready within $StartupTimeoutSec s - see $log" -ForegroundColor Red }
    }
}

Write-Host ""
Write-Host "Eureka dashboard : http://localhost:8761" -ForegroundColor Green
Write-Host "Swagger UI       : http://localhost:8080/swagger-ui.html" -ForegroundColor Green
Write-Host "Stop everything  : powershell -File tools\stop-services-maven.ps1"
