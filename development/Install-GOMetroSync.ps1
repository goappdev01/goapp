param(
  [Parameter(Mandatory=$true)][string]$ConfigPath,
  [Parameter(Mandatory=$true)][string]$NodePath,
  [switch]$InstallLogonTask
)
$ErrorActionPreference='Stop'
$resolvedConfig=(Resolve-Path -LiteralPath $ConfigPath).Path
$config=Get-Content -LiteralPath $resolvedConfig -Raw | ConvertFrom-Json
if (!$config.targets -or !(Test-Path -LiteralPath $NodePath -PathType Leaf)) { throw 'Faltan configuración o Node existentes.' }
$sync=Join-Path (Split-Path $PSScriptRoot -Parent) 'tools/metro-sync/sync.cjs'
if (!(Test-Path -LiteralPath $sync -PathType Leaf)) { throw 'No se encuentra el motor común versionado.' }
# A scheduled task does not inherit Codex's temporary PATH. Resolve the existing Git once.
if (!$config.gitExecutable) {
  $existingGit=(Get-Command git.exe -ErrorAction Stop).Source
  Copy-Item -LiteralPath $resolvedConfig -Destination ($resolvedConfig+'.before-git-path') -ErrorAction Stop
  $config | Add-Member -NotePropertyName gitExecutable -NotePropertyValue $existingGit
  [IO.File]::WriteAllText($resolvedConfig, ($config | ConvertTo-Json -Depth 10), [Text.UTF8Encoding]::new($false))
}
$owner=[Security.Principal.WindowsIdentity]::GetCurrent().Name
if ($InstallLogonTask) {
  $taskName='GO Metro MAIN Sync - '+$env:COMPUTERNAME
  if (Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue) { throw 'La tarea ya existe; revisar antes de sustituirla.' }
  $arguments='--use-system-ca "'+$sync+'" --config "'+$resolvedConfig+'" --watch'
  $action=New-ScheduledTaskAction -Execute $NodePath -Argument $arguments -WorkingDirectory (Split-Path $sync -Parent)
  $trigger=New-ScheduledTaskTrigger -AtLogOn -User $owner
  $principal=New-ScheduledTaskPrincipal -UserId $owner -LogonType Interactive -RunLevel Limited
  $settings=New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero)
  Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description 'Sincronización conservadora de checkouts Metro. No ejecuta fábricas, tarjetas, API ni despliegues.' | Out-Null
  Start-ScheduledTask -TaskName $taskName
  Get-ScheduledTask -TaskName $taskName | Select-Object TaskName,State
} else {
  & $NodePath --use-system-ca $sync --config $resolvedConfig --verify-only
  if ($LASTEXITCODE) { throw 'La verificación no se ha completado; no se ha instalado ninguna tarea.' }
}
