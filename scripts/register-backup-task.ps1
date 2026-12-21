<#
  Sets Windows Task Scheduler to run backup-db.ps1 every day, as SYSTEM
  (runs even when nobody is logged in). Needs an ADMINISTRATOR PowerShell.
  Normally called by the backup GUI (backup-gui.pyw) when you click "Save schedule".
  By hand:
    powershell -NoProfile -ExecutionPolicy Bypass -File "<app folder>\scripts\register-backup-task.ps1" -Time 23:00 -BackupDir "E:\MIS Backups"
  Optional: -CopyTo "F:\Second copy"  -KeepDays 30
  Remove the schedule:  Unregister-ScheduledTask -TaskName 'MIS Checklist DB Backup' -Confirm:$false

  SYSTEM can use local and USB/external drives, NOT mapped network drives or Google Drive's G: drive.
  If the PC is off at that time, the backup runs as soon as possible afterwards (StartWhenAvailable).
#>
param(
  [ValidatePattern('^([01]\d|2[0-3]):[0-5]\d$')][string]$Time = '23:00',
  [string]$BackupDir = 'D:\Backups\mis',
  [string]$CopyTo = '',
  [ValidateRange(1, 3650)][int]$KeepDays = 30,
  [string]$TaskName = 'MIS Checklist DB Backup'
)
$ErrorActionPreference = 'Stop'

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
  [Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) { throw 'Run this in an ADMINISTRATOR PowerShell (right-click PowerShell > Run as administrator).' }

$script = Join-Path $PSScriptRoot 'backup-db.ps1'
if (-not (Test-Path -LiteralPath $script)) { throw "Not found: $script" }
foreach ($p in @($BackupDir, $CopyTo)) { if ($p -match '"') { throw 'Folder names cannot contain a double quote' } }

# A trailing \ before the closing quote would escape it, so strip it ("E:\" becomes "E:\.")
function Format-Dir([string]$d) { $d = $d.TrimEnd('\'); if ($d -match ':$') { $d += '\.' }; return $d }
$arg = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{0}" -BackupDir "{1}" -KeepDays {2}' -f $script, (Format-Dir $BackupDir), $KeepDays
if ($CopyTo) { $arg += ' -CopyTo "{0}"' -f (Format-Dir $CopyTo) }

$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $arg
$trigger = New-ScheduledTaskTrigger -Daily -At $Time
$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -ExecutionTimeLimit (New-TimeSpan -Minutes 30) -MultipleInstances IgnoreNew

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings `
  -Description 'Daily backup of the MIS checklist database (backup-db.ps1). Log: <app>\logs\backup-log.txt' -Force | Out-Null

$t = Get-ScheduledTask -TaskName $TaskName
Write-Output ("Scheduled '{0}' daily at {1} as SYSTEM. State: {2}" -f $TaskName, $Time, $t.State)
