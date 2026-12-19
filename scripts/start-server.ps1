<#
  Starts the checklist app (next start on port 3000) and keeps it running:
  if the app stops for any reason, it is started again after 10 seconds, forever.
  Normally run by the 'MIS Checklist Server' scheduled task at PC start-up
  (see register-server-task.ps1); can also be run by hand:
    powershell -NoProfile -ExecutionPolicy Bypass -File "<app folder>\scripts\start-server.ps1"

  A copy of this app already on the port (e.g. left behind by Stop-ScheduledTask) is replaced,
  so stopping and starting the task = restart with the latest build.
  Stop the app completely:  Stop-ScheduledTask -TaskName 'MIS Checklist Server'
                            then  ...start-server.ps1 -Stop
  Logs: <app folder>\logs\ : start-log.txt (one line per start/stop), server.log, server-error.log
  Needs a production build first:  npm run build
#>
param(
  [int]$Port = 3000,
  [int]$DbPort = 5432,
  [switch]$Stop
)
$ErrorActionPreference = 'Stop'
$app = Split-Path $PSScriptRoot -Parent
$logDir = Join-Path $app 'logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$startLog = Join-Path $logDir 'start-log.txt'
$next = Join-Path $app 'node_modules\next\dist\bin\next'

function Write-Log([string]$msg) {
  Add-Content -Path $startLog -Value ('{0}  {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $msg) -Encoding UTF8
}

function Test-Port([int]$p) {
  $c = New-Object System.Net.Sockets.TcpClient
  try { $c.Connect('127.0.0.1', $p); return $true } catch { return $false } finally { $c.Close() }
}

# Stops a copy of THIS app listening on the port. Returns $false if the port is used by something else.
function Stop-OldCopy {
  $conn = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $conn) { return $true }
  $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$($conn.OwningProcess)"
  if ($proc -and $proc.CommandLine -like "*$app*next*start*") {
    Stop-Process -Id $proc.ProcessId -Force
    Start-Sleep -Seconds 2
    Write-Log "STOPPED old copy (PID $($proc.ProcessId))"
    return $true
  }
  return $false
}

try {
  if ($Stop) { [void](Stop-OldCopy); exit 0 }

  $node = Join-Path $env:ProgramFiles 'nodejs\node.exe'
  if (-not (Test-Path -LiteralPath $node)) { $node = (Get-Command node.exe).Source }
  if (-not (Test-Path -LiteralPath $next)) { throw "Next.js not installed. Run 'npm install' in $app" }
  if (-not (Test-Path -LiteralPath (Join-Path $app '.next\BUILD_ID'))) { throw "No production build. Run 'npm run build' in $app" }
  if (-not (Test-Path -LiteralPath (Join-Path $app '.env.local'))) { throw "Settings file missing: $app\.env.local" }

  while ($true) {
    if (-not (Stop-OldCopy)) {
      Write-Log "WAITING  port $Port is used by another program; trying again in 60 s"
      Start-Sleep -Seconds 60; continue
    }
    # Wait for PostgreSQL (at boot its service may start after this task)
    if (-not (Test-Port $DbPort)) {
      Write-Log "WAITING  for PostgreSQL on port $DbPort"
      while (-not (Test-Port $DbPort)) { Start-Sleep -Seconds 5 }
    }
    # Keep the previous run's logs as .old
    foreach ($n in 'server.log', 'server-error.log') {
      $f = Join-Path $logDir $n
      if (Test-Path -LiteralPath $f) { Move-Item -LiteralPath $f -Destination "$f.old" -Force }
    }
    Write-Log "STARTING  port $Port"
    $p = Start-Process -FilePath $node -ArgumentList @("`"$next`"", 'start', '-H', '0.0.0.0', '-p', "$Port") `
      -WorkingDirectory $app -NoNewWindow -PassThru -Wait `
      -RedirectStandardOutput (Join-Path $logDir 'server.log') `
      -RedirectStandardError (Join-Path $logDir 'server-error.log')
    Write-Log "STOPPED  exit code $($p.ExitCode); restarting in 10 s"
    Start-Sleep -Seconds 10
  }
}
catch {
  Write-Log "FAILED  $($_.Exception.Message)"
  exit 1
}
