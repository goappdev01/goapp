[CmdletBinding()]
param(
  [switch]$CheckOnly,
  [int]$OnlyPort = 0
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$tailscaleHost = '100.105.48.111'
$mainRepo = 'C:\Users\Usuario\Documents\Codex\2026-09-29\hol\work\goapp'
$spacesRepo = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$mainMobile = Join-Path $mainRepo 'artifacts\go-app-mobile'
$spacesMobile = Join-Path $spacesRepo 'artifacts\go-app-mobile'
$nodeExe = (Get-Command node.exe -ErrorAction Stop).Source

function Invoke-GitText {
  param([string]$Repo, [string[]]$Arguments)
  $result = & git -C $Repo @Arguments 2>&1
  if ($LASTEXITCODE -ne 0) {
    throw "git $($Arguments -join ' ') failed in $Repo. No Metro was stopped."
  }
  return (@($result) -join "`n").Trim()
}

function Test-GitAncestor {
  param([string]$Repo, [string]$Ancestor, [string]$Descendant)
  & git -C $Repo merge-base --is-ancestor $Ancestor $Descendant 2>$null
  return $LASTEXITCODE -eq 0
}

function Get-GitChanges {
  param([string]$Repo)
  $changes = & git -C $Repo status --porcelain=v1 --untracked-files=all 2>$null
  if ($LASTEXITCODE -ne 0) { throw "Could not inspect local Git changes in $Repo." }
  return (@($changes) -join "`n").Trim()
}

function Get-PortListenerPids {
  param([int]$Port)
  $pattern = '^\s*TCP\s+\S+:' + [regex]::Escape([string]$Port) +
    '\s+\S+\s+LISTENING\s+(?<pid>\d+)\s*$'
  $pids = @()
  foreach ($line in (netstat -ano -p tcp)) {
    $match = [regex]::Match($line, $pattern)
    if ($match.Success) { $pids += [int]$match.Groups['pid'].Value }
  }
  return @($pids | Sort-Object -Unique)
}

function Get-PortMetroOwners {
  param([int]$Port, [string[]]$AllowedRoots)
  $owners = @()
  foreach ($listenerPid in (Get-PortListenerPids -Port $Port)) {
    $process = Get-CimInstance Win32_Process -Filter "ProcessId = $listenerPid"
    if (-not $process -or $process.Name -ne 'node.exe') {
      throw "Port $Port is owned by PID $listenerPid, which is not an identifiable Node Metro. Nothing was stopped."
    }
    $commandLine = [string]$process.CommandLine
    if ($commandLine -notmatch '(?i)expo[\\/]bin[\\/]cli' -or
      $commandLine -notmatch '(?i)\bstart\b' -or
      $commandLine -notmatch ('(?i)--port\s+' + $Port + '\b')) {
      throw "Port $Port is owned by an unidentified process. Nothing was stopped."
    }
    $matchedRoot = @($AllowedRoots | Where-Object {
      $commandLine.IndexOf($_, [System.StringComparison]::OrdinalIgnoreCase) -ge 0
    })
    if ($matchedRoot.Count -ne 1) {
      throw "Port $Port is not served from an authorized PC1 checkout. Nothing was stopped."
    }
    $owners += [pscustomobject]@{
      Port = $Port
      PID = [int]$listenerPid
      Root = $matchedRoot[0]
      CommandLine = $commandLine
    }
  }
  return @($owners)
}

function Get-SourceState {
  param([string]$Name, [string]$Repo)
  $root = Invoke-GitText $Repo @('rev-parse', '--show-toplevel')
  $branch = Invoke-GitText $Repo @('branch', '--show-current')
  $head = Invoke-GitText $Repo @('rev-parse', 'HEAD')
  $dirty = Get-GitChanges $Repo
  return [pscustomobject]@{ Name = $Name; Repo = $root; Branch = $branch; Head = $head; Dirty = $dirty }
}

function Read-DotEnvValue {
  param([string]$Path, [string]$Name)
  if (-not (Test-Path -LiteralPath $Path)) { throw "Required local config is missing: $Path" }
  $entries = @(Get-Content -LiteralPath $Path | Where-Object {
    $_ -match ('^\s*' + [regex]::Escape($Name) + '\s*=')
  })
  if ($entries.Count -ne 1) { throw "Expected exactly one $Name entry in $Path." }
  $match = [regex]::Match($entries[0], '^\s*[^=]+\s*=\s*(.*)\s*$')
  if (-not $match.Success) { throw "Invalid $Name entry in $Path." }
  $value = $match.Groups[1].Value.Trim()
  if ($value.Length -ge 2 -and (($value.StartsWith('"') -and $value.EndsWith('"')) -or
      ($value.StartsWith("'") -and $value.EndsWith("'")))) {
    $value = $value.Substring(1, $value.Length - 2)
  }
  if (-not $value) { throw "$Name is empty in $Path." }
  return $value
}

function Get-Pc1PublicMetroConfig {
  $dotenv = Join-Path $mainMobile '.env.local'
  $apiValue = Read-DotEnvValue $dotenv 'EXPO_PUBLIC_API_URL'
  $bridgeValue = Read-DotEnvValue $dotenv 'EXPO_PUBLIC_GO_BRIDGE_URL'
  $apiUri = [uri]$apiValue
  $bridgeUri = [uri]$bridgeValue
  if (-not $apiUri.IsAbsoluteUri -or $apiUri.Scheme -ne 'https' -or
      $apiUri.Host -ne 'goapp-api-production.up.railway.app' -or
      $apiUri.AbsolutePath.TrimEnd('/') -ne '/api' -or $apiUri.UserInfo -or $apiUri.Query -or $apiUri.Fragment) {
    throw 'EXPO_PUBLIC_API_URL does not match the authorized Railway API endpoint.'
  }
  if (-not $bridgeUri.IsAbsoluteUri -or $bridgeUri.Scheme -ne 'https' -or
      -not $bridgeUri.Host.EndsWith('.ts.net', [System.StringComparison]::OrdinalIgnoreCase) -or
      $bridgeUri.AbsolutePath.TrimEnd('/') -ne '/remote/v2' -or $bridgeUri.UserInfo -or
      $bridgeUri.Query -or $bridgeUri.Fragment) {
    throw 'EXPO_PUBLIC_GO_BRIDGE_URL is not a valid private GO bridge endpoint.'
  }
  return [pscustomobject]@{
    ApiUrl = $apiUri.GetLeftPart([System.UriPartial]::Path).TrimEnd('/')
    ApiHost = $apiUri.Host
    BridgeUrl = $bridgeUri.GetLeftPart([System.UriPartial]::Path).TrimEnd('/')
  }
}

$allowedRoots = @($mainMobile, $spacesMobile)
$targets = @(
  [pscustomobject]@{
    Port = 8088; Name = 'MAIN'; MobileRoot = $mainMobile; AllowedRoots = $allowedRoots
    # MAIN carries the published entry point and the base guided-capture flow.
    # Worktree-only copy/UX markers are verified on 8089 below.
    Markers = @('landing-go-espacios-shortcut', 'Open Admin GO', 'Captura guiada')
  },
  [pscustomobject]@{
    Port = 8089; Name = 'GO Espacios'; MobileRoot = $spacesMobile; AllowedRoots = $allowedRoots
    Markers = @('landing-go-espacios-shortcut', 'Open Admin GO', 'Muestras visuales capturadas durante el vídeo', 'space-capture-orbit')
  }
)
if ($OnlyPort -ne 0 -and $OnlyPort -notin @(8088, 8089)) {
  throw 'OnlyPort must be 8088, 8089, or 0 for both.'
}
$selectedTargets = if ($OnlyPort -eq 0) { $targets } else { @($targets | Where-Object Port -eq $OnlyPort) }
$publicMetroConfig = Get-Pc1PublicMetroConfig

# Preflight every listener first. A foreign process prevents all changes.
$ownerSnapshot = @()
foreach ($target in $selectedTargets) {
  $ownerSnapshot += Get-PortMetroOwners -Port $target.Port -AllowedRoots $target.AllowedRoots
}

$mainState = Get-SourceState 'MAIN' $mainRepo
$spacesState = Get-SourceState 'GO Espacios' $spacesRepo

if ($mainState.Branch -ne 'main' -or $spacesState.Branch -ne 'codex/go-spaces-guided-capture-20261201') {
  throw 'Checkout branch mismatch. No Metro was stopped.'
}
if ($mainState.Dirty -or $spacesState.Dirty) {
  throw 'A source checkout has local changes. Commit or preserve them first; this script will not overwrite local work or stop Metros.'
}

if ($CheckOnly) {
  $mainRef = Invoke-GitText $mainRepo @('rev-parse', 'origin/main')
  $spacesMainRef = Invoke-GitText $spacesRepo @('rev-parse', 'origin/main')
  $spacesContainsMain = Test-GitAncestor $spacesRepo $spacesMainRef $spacesState.Head
  foreach ($target in $selectedTargets) {
    $actual = @($ownerSnapshot | Where-Object Port -eq $target.Port)
    [pscustomobject]@{
      Port = $target.Port
      ExpectedBranch = if ($target.Name -eq 'MAIN') { $mainState.Branch } else { $spacesState.Branch }
      ExpectedRoot = $target.MobileRoot
      CurrentRoot = if ($actual.Count) { $actual[0].Root } else { '(not running)' }
      PID = if ($actual.Count) { $actual[0].PID } else { $null }
      SourceHead = if ($target.Name -eq 'MAIN') { $mainState.Head } else { $spacesState.Head }
      OriginMain = if ($target.Name -eq 'MAIN') { $mainRef } else { $spacesMainRef }
      ApiHost = $publicMetroConfig.ApiHost
      BridgeConfigured = [bool]$publicMetroConfig.BridgeUrl
      GoSpacesContainsMain = if ($target.Name -eq 'GO Espacios') { $spacesContainsMain } else { $null }
    } | Format-List
  }
  return
}

if (-not (Test-Path -LiteralPath (Join-Path $mainRepo '.git')) -or
  -not (Test-Path -LiteralPath (Join-Path $spacesRepo '.git'))) {
  throw 'Expected PC1 Git checkouts were not found. No Metro was stopped.'
}

# Fetch only the official MAIN ref. Advance the local MAIN checkout only when it is clean and fast-forwardable.
Invoke-GitText $mainRepo @('fetch', 'origin', 'main') | Out-Null
$mainState = Get-SourceState 'MAIN' $mainRepo
$latestMain = Invoke-GitText $mainRepo @('rev-parse', 'origin/main')
if ($mainState.Head -ne $latestMain -and $OnlyPort -ne 8089) {
  if (-not (Test-GitAncestor $mainRepo $mainState.Head $latestMain)) {
    throw 'Local MAIN has unique commits or diverged. No checkout or Metro was changed.'
  }
  Invoke-GitText $mainRepo @('merge', '--ff-only', 'origin/main') | Out-Null
}

# Integrate official MAIN into the feature worktree only when clean; keep this branch separate from MAIN.
$spacesState = Get-SourceState 'GO Espacios' $spacesRepo
$spacesMain = Invoke-GitText $spacesRepo @('rev-parse', 'origin/main')
if (($OnlyPort -eq 0 -or $OnlyPort -eq 8089) -and -not (Test-GitAncestor $spacesRepo $spacesMain $spacesState.Head)) {
  Invoke-GitText $spacesRepo @('merge', '--no-ff', '--no-edit', 'origin/main') | Out-Null
}
foreach ($source in @((Get-SourceState 'MAIN' $mainRepo), (Get-SourceState 'GO Espacios' $spacesRepo))) {
  if ($source.Dirty) { throw "$($source.Name) became dirty during sync; refusing to stop or restart Metros." }
}
foreach ($target in $selectedTargets) {
  $cli = Join-Path $target.MobileRoot 'node_modules\expo\bin\cli'
  if (-not (Test-Path -LiteralPath $cli)) { throw "Expo CLI missing in $($target.Name); no Metro was stopped." }
}

$previousApiUrl = [Environment]::GetEnvironmentVariable('EXPO_PUBLIC_API_URL', 'Process')
$previousBridgeUrl = [Environment]::GetEnvironmentVariable('EXPO_PUBLIC_GO_BRIDGE_URL', 'Process')
$previousPackagerHost = [Environment]::GetEnvironmentVariable('REACT_NATIVE_PACKAGER_HOSTNAME', 'Process')
$env:EXPO_PUBLIC_API_URL = $publicMetroConfig.ApiUrl
$env:EXPO_PUBLIC_GO_BRIDGE_URL = $publicMetroConfig.BridgeUrl
$env:REACT_NATIVE_PACKAGER_HOSTNAME = $tailscaleHost
try {
foreach ($target in $selectedTargets) {
  $cli = Join-Path $target.MobileRoot 'node_modules\expo\bin\cli'
  foreach ($owner in @($ownerSnapshot | Where-Object Port -eq $target.Port)) {
    Stop-Process -Id $owner.PID -ErrorAction Stop
    for ($i = 0; $i -lt 40 -and (Get-Process -Id $owner.PID -ErrorAction SilentlyContinue); $i++) {
      Start-Sleep -Milliseconds 250
    }
    if (Get-Process -Id $owner.PID -ErrorAction SilentlyContinue) {
      throw "Previous Metro PID $($owner.PID) on $($target.Port) did not stop."
    }
  }

  $expoDir = Join-Path $target.MobileRoot '.expo'
  if (-not (Test-Path -LiteralPath $expoDir)) { New-Item -ItemType Directory -Path $expoDir | Out-Null }
  $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
  $stdout = Join-Path $expoDir "metro-$($target.Port)-$stamp.stdout.log"
  $stderr = Join-Path $expoDir "metro-$($target.Port)-$stamp.stderr.log"
  $arguments = '"' + $cli + '" start --lan --port ' + $target.Port + ' --clear'
  $started = Start-Process -FilePath $nodeExe -ArgumentList $arguments -WorkingDirectory $target.MobileRoot `
    -WindowStyle Hidden -PassThru -RedirectStandardOutput $stdout -RedirectStandardError $stderr

  $manifest = $null
  for ($attempt = 0; $attempt -lt 90 -and -not $manifest; $attempt++) {
    try { $manifest = Invoke-RestMethod -Uri "http://${tailscaleHost}:$($target.Port)/manifest?platform=ios&dev=true&minify=false" -TimeoutSec 4 }
    catch { Start-Sleep -Seconds 2 }
  }
  if (-not $manifest) { throw "Metro $($target.Port), PID $($started.Id), did not publish its iOS manifest. Check $stderr." }
  $bundleUrl = [uri]$manifest.launchAsset.url
  if ($bundleUrl.Port -ne $target.Port -or $bundleUrl.Host -ne $tailscaleHost) {
    throw "Metro $($target.Port) announced an unexpected bundle host or port."
  }
  $bundle = Invoke-WebRequest -Uri $bundleUrl.AbsoluteUri -UseBasicParsing -TimeoutSec 240
  if ([int]$bundle.StatusCode -ne 200) { throw "Metro $($target.Port) bundle returned HTTP $([int]$bundle.StatusCode)." }
  if (-not $bundle.Content.Contains($publicMetroConfig.ApiUrl)) {
    throw "Metro $($target.Port) bundle does not contain the authorized public API base."
  }
  if (-not $bundle.Content.Contains($publicMetroConfig.BridgeUrl)) {
    throw "Metro $($target.Port) bundle does not contain the configured GO bridge endpoint."
  }
  foreach ($marker in $target.Markers) {
    if (-not $bundle.Content.Contains($marker)) { throw "Metro $($target.Port) bundle is missing required code marker '$marker'." }
  }
  $sourceHead = if ($target.Name -eq 'MAIN') { Invoke-GitText $mainRepo @('rev-parse', 'HEAD') }
    else { Invoke-GitText $spacesRepo @('rev-parse', 'HEAD') }
  [pscustomobject]@{
    Port = $target.Port; PID = $started.Id; Source = $target.Name; Root = $target.MobileRoot
    SourceHead = $sourceHead; Runtime = $manifest.runtimeVersion; BundleStatus = [int]$bundle.StatusCode
    BundleBytes = [System.Text.Encoding]::UTF8.GetByteCount($bundle.Content)
    MarkersVerified = $target.Markers.Count; ApiBaseVerified = $true; BridgeEndpointVerified = $true
    Stdout = $stdout; Stderr = $stderr
  } | Format-List
}
} finally {
  [Environment]::SetEnvironmentVariable('EXPO_PUBLIC_API_URL', $previousApiUrl, 'Process')
  [Environment]::SetEnvironmentVariable('EXPO_PUBLIC_GO_BRIDGE_URL', $previousBridgeUrl, 'Process')
  [Environment]::SetEnvironmentVariable('REACT_NATIVE_PACKAGER_HOSTNAME', $previousPackagerHost, 'Process')
}
