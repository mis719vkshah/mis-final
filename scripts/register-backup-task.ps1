<#
  Sets Windows Task Scheduler to run backup-db.ps1 every day.
  Run once (PowerShell):
    powershell -NoProfile -ExecutionPolicy Bypass -File "D:\Download\deep\mis2\checklist-app\scripts\register-backup-task.ps1"
  Change the time:  ... register-backup-task.ps1 -Time 18:30
  Remove the schedule:  Unregister-ScheduledTask -TaskName 'MIS Checklist DB Backup' -Confirm:$false

  Runs as the signed-in Windows user. If the PC is off or signed out at that time,
  it runs as soon as possible afterwards (StartWhenAvailable).
#>
param(
  [ValidatePattern('^([01]\d|2[0-3]):[0-5]\d$')][string]$Time = '23:00',
  [string]$TaskName = 'MIS Checklist DB Backup'
)
$ErrorActionPreference = 'Stop'
$script = Join-Path $PSScriptRoot 'backup-db.ps1'
if (-not (Test-Path -LiteralPath $script)) { throw "Not found: $script" }

$action = New-ScheduledTaskAction -Execute 'powershell.exe' `
  -Argument ('-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{0}"' -f $script)
$trigger = New-ScheduledTaskTrigger -Daily -At $Time
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -ExecutionTimeLimit (New-TimeSpan -Minutes 30) -MultipleInstances IgnoreNew

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings `
  -Description 'Daily backup of the MIS checklist database (backup-db.ps1). Log: D:\Backups\mis\backup-log.txt' -Force | Out-Null

$t = Get-ScheduledTask -TaskName $TaskName
Write-Output ("Scheduled '{0}' daily at {1}. State: {2}" -f $TaskName, $Time, $t.State)
