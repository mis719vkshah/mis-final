<#
  Makes the checklist app start by itself whenever the PC starts (no log-in needed).
  Run ONCE in an ADMINISTRATOR PowerShell:
    powershell -NoProfile -ExecutionPolicy Bypass -File "<app folder>\scripts\register-server-task.ps1"

  Start now without rebooting:  Start-ScheduledTask -TaskName 'MIS Checklist Server'
  Restart (e.g. after npm run build):  Stop-ScheduledTask, then Start-ScheduledTask
  Remove auto-start:            Unregister-ScheduledTask -TaskName 'MIS Checklist Server' -Confirm:$false

  Runs start-server.ps1 as SYSTEM at start-up. start-server.ps1 itself restarts the app whenever
  it stops (10 s later, no limit). Windows' own retry (5 times, 1 minute apart) only covers the
  script failing to launch. Logs: <app folder>\logs\
#>
param([string]$TaskName = 'MIS Checklist Server')
$ErrorActionPreference = 'Stop'

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
  [Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) { throw 'Run this in an ADMINISTRATOR PowerShell (right-click PowerShell > Run as administrator).' }

$script = Join-Path $PSScriptRoot 'start-server.ps1'
if (-not (Test-Path -LiteralPath $script)) { throw "Not found: $script" }

$action = New-ScheduledTaskAction -Execute 'powershell.exe' `
  -Argument ('-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{0}"' -f $script)
$trigger = New-ScheduledTaskTrigger -AtStartup
$trigger.Delay = 'PT30S'   # give Windows and PostgreSQL 30 seconds head start
$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew `
  -RestartCount 5 -RestartInterval (New-TimeSpan -Minutes 1)

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings `
  -Description 'Starts the MIS checklist app (port 3000) at PC start-up. Script: start-server.ps1. Logs: app\logs\' -Force | Out-Null

$t = Get-ScheduledTask -TaskName $TaskName
Write-Output ("Registered '{0}' to run at PC start-up as SYSTEM. State: {1}" -f $TaskName, $t.State)
Write-Output "Start it now without rebooting:  Start-ScheduledTask -TaskName '$TaskName'"
