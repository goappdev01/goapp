# Run manually in PC1 PowerShell when automatic process control is unavailable.
# This script touches only the Metro belonging to this checkout on port 8089.
$ErrorActionPreference = 'Stop'
$mobileRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
if ($mobileRoot -notlike '*\go-espacios-demo\goapp\artifacts\go-app-mobile') {
  throw 'This launcher is restricted to the existing GO Espacios worktree.'
}
$expoCli = Join-Path $mobileRoot 'node_modules\expo\bin\cli'
if (!(Test-Path -LiteralPath $expoCli)) { throw 'Existing Expo installation not found. No installation was attempted.' }
$listeners = @(Get-NetTCPConnection -LocalPort 8089 -State Listen -ErrorAction SilentlyContinue)
$processIds = @($listeners.OwningProcess | Sort-Object -Unique)
foreach ($processId in $processIds) {
  $running = Get-CimInstance Win32_Process -Filter "ProcessId=$processId"
  if (!$running -or !$running.CommandLine.Contains($expoCli) -or $running.CommandLine -notmatch '--port\s+8089(?:\s|$)') {
    throw "Port 8089 belongs to another process ($processId). Nothing was stopped."
  }
}
foreach ($processId in $processIds) { Stop-Process -Id $processId }
$oldApi = $env:EXPO_PUBLIC_API_URL
$oldHost = $env:REACT_NATIVE_PACKAGER_HOSTNAME
$oldPort = $env:RCT_METRO_PORT
try {
  $env:EXPO_PUBLIC_API_URL = 'https://goapp-api-production.up.railway.app/api'
  $env:REACT_NATIVE_PACKAGER_HOSTNAME = '100.105.48.111'
  $env:RCT_METRO_PORT = '8089'
  $logPrefix = Join-Path $env:TEMP ('go-spaces-8089-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
  $nodeExe = (Get-Command node.exe).Source
  $metro = Start-Process -FilePath $nodeExe -ArgumentList @(('"' + $expoCli + '"'), 'start', '--go', '--lan', '--port', '8089') `
    -WorkingDirectory $mobileRoot -WindowStyle Hidden -RedirectStandardOutput ($logPrefix + '.out.log') `
    -RedirectStandardError ($logPrefix + '.err.log') -PassThru
  Write-Output "GO Espacios 8089 started: PID $($metro.Id)"
  Write-Output 'Expo Go: exp://100.105.48.111:8089'
  Write-Output "Logs: $logPrefix"
} finally {
  $env:EXPO_PUBLIC_API_URL = $oldApi
  $env:REACT_NATIVE_PACKAGER_HOSTNAME = $oldHost
  $env:RCT_METRO_PORT = $oldPort
}
