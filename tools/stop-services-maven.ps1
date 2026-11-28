# Stops every process listening on the ByteVault service ports (the forked Spring Boot JVMs),
# then the Maven launcher JVMs that were running spring-boot:run for this project.
$ports = 8080, 8081, 8084, 8085, 8086, 8087, 8088, 8089, 8090, 8091, 8092, 8093, 8761, 8888
foreach ($p in $ports) {
    Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue |
        ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue; Write-Host "Stopped :$p (pid $($_.OwningProcess))" }
}
Get-CimInstance Win32_Process -Filter "Name='java.exe'" |
    Where-Object { $_.CommandLine -match 'spring-boot:run' -and $_.CommandLine -match 'ProductManagementSystem' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue; Write-Host "Stopped Maven launcher pid $($_.ProcessId)" }
