param(
  [string]$StatusPath = (Join-Path $PSScriptRoot 'status.json')
)

$ErrorActionPreference = 'Stop'
$project = 'xiyxziyjpgnqfecbhmqn'
$hostName = 'aws-1-eu-west-1.pooler.supabase.com'
$toolRoot = 'C:\Users\Usuario\Documents\Codex\2026-09-29\hol\go-admin-local-tests\postgres17\pgsql\bin'
$pgDump = Join-Path $toolRoot 'pg_dump.exe'
$pgRestore = Join-Path $toolRoot 'pg_restore.exe'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$folderName = "Supabase-goapp-$stamp"
$externalDir = Join-Path 'E:\GO-Backups-Privado' $folderName
$internalDir = Join-Path 'C:\Users\Usuario\Documents\GO-Backups' $folderName
$fileName = "goapp-postgres-$stamp.dump"

function New-PrivateDirectory([string]$path) {
  if (Test-Path -LiteralPath $path) { throw "Destination already exists: $path" }
  New-Item -ItemType Directory -Path $path -ErrorAction Stop | Out-Null
  $ownerSid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User
  & "$env:SystemRoot\System32\icacls.exe" $path '/inheritance:r' '/grant:r' "*$($ownerSid.Value):(OI)(CI)F" '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Could not protect the new directory: $path" }
}

try {
  if (!(Test-Path -LiteralPath $pgDump) -or !(Test-Path -LiteralPath $pgRestore)) {
    throw 'PostgreSQL 17 tools are unavailable.'
  }
  New-PrivateDirectory $externalDir
  New-PrivateDirectory $internalDir
  $partial = Join-Path $externalDir "$fileName.partial"
  $env:PGSSLMODE = 'require'
  $env:PGCONNECT_TIMEOUT = '15'
  $env:PGAPPNAME = 'goapp-backup-20261125'
  Write-Host 'GO / Supabase: escribe la contraseña de la BASE DE DATOS en esta ventana.' -ForegroundColor Cyan
  Write-Host 'La entrada permanece oculta. No la escribas en Codex ni la pegues en el chat.'
  & $pgDump --host=$hostName --port=5432 --username="postgres.$project" --dbname=postgres --format=custom --file=$partial --password
  if ($LASTEXITCODE -ne 0) { throw "pg_dump failed with exit code $LASTEXITCODE" }
  $item = Get-Item -LiteralPath $partial
  if ($item.Length -lt 1024) { throw 'The archive is unexpectedly small.' }
  & $pgRestore --list $partial > $null
  if ($LASTEXITCODE -ne 0) { throw "pg_restore could not read the archive (exit $LASTEXITCODE)" }
  $externalDump = Join-Path $externalDir $fileName
  Move-Item -LiteralPath $partial -Destination $externalDump
  $internalPartial = Join-Path $internalDir "$fileName.partial"
  Copy-Item -LiteralPath $externalDump -Destination $internalPartial -ErrorAction Stop
  $externalHash = (Get-FileHash -LiteralPath $externalDump -Algorithm SHA256).Hash
  $internalHash = (Get-FileHash -LiteralPath $internalPartial -Algorithm SHA256).Hash
  if ($externalHash -ne $internalHash -or (Get-Item -LiteralPath $internalPartial).Length -ne $item.Length) {
    throw 'The two copies differ in size or SHA-256.'
  }
  $internalDump = Join-Path $internalDir $fileName
  Move-Item -LiteralPath $internalPartial -Destination $internalDump
  $manifest = [ordered]@{
    project = $project; database = 'postgres'; sourceHost = $hostName; sourcePort = 5432
    createdAt = (Get-Date).ToString('o'); pgDumpVersion = (& $pgDump --version)
    bytes = $item.Length; sha256 = $externalHash
    externalDump = $externalDump; internalDump = $internalDump
    archiveListReadable = $true; isolatedRestoreVerified = $false
  }
  $json = $manifest | ConvertTo-Json -Depth 3
  $json | Set-Content -LiteralPath (Join-Path $externalDir 'manifest.json') -Encoding UTF8
  $json | Set-Content -LiteralPath (Join-Path $internalDir 'manifest.json') -Encoding UTF8
  [ordered]@{ stage = 'copied'; externalDump = $externalDump; internalDump = $internalDump;
    bytes = $item.Length; sha256 = $externalHash } | ConvertTo-Json |
    Set-Content -LiteralPath $StatusPath -Encoding UTF8
  Write-Host 'Volcado guardado y verificado en ambos discos. Falta la prueba de restauración local.' -ForegroundColor Green
} catch {
  [ordered]@{ stage = 'failed'; message = $_.Exception.Message; externalDir = $externalDir;
    internalDir = $internalDir } | ConvertTo-Json | Set-Content -LiteralPath $StatusPath -Encoding UTF8
  Write-Host "No se completó el respaldo: $($_.Exception.Message)" -ForegroundColor Red
} finally {
  Remove-Item Env:PGSSLMODE,Env:PGCONNECT_TIMEOUT,Env:PGAPPNAME -ErrorAction SilentlyContinue
}
