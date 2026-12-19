<#
  Starts the checklist app (next start on port 3000) and keeps a log.
  Normally run by the 'MIS Checklist Server' scheduled task at PC start-up
  (see register-server-task.ps1); can also be run by hand:
    powershell -NoProfile -ExecutionPolicy Bypass -File "<app folder>\scripts\start-server.ps1"

  Waits up to 3 minutes for PostgreSQL (localhost:5432) before starting.
  Logs: <app folder>\logs\server.log (app output), server-error.log (errors),
        start-log.txt (one line per start attempt).
  Needs a production build first:  npm run build
#>
param(
  [int]$Port = 3000,
  [int]$DbPort = 5432,
  [int]$DbWaitSeconds = 180
)
$ErrorActionPreference = 'Stop'
$app = Split-Path $PSScriptRoot -Parent
$logDir = Join-Path $app 'logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$startLog = Join-Path $logDir 'start-log.txt'

function Write-Log([string]$msg) {
  Add-Content -Path $startLog -Value ('{0}  {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $msg) -Encoding UTF8
}

function Test-Port([int]$p) {
  $c = New-Object System.Net.Sockets.TcpClient
  try { $c.Connect('127.0.0.1', $p); return $true } catch { return $false } finally { $c.Close() }
}

try {
  $node = Join-Path $env:ProgramFiles 'nodejs\node.exe'
  if (-not (Test-Path -LiteralPath $node)) { $node = (Get-Command node.exe).Source }
  $next = Join-Path $app 'node_modules\next\dist\bin\next'
  if (-not (Test-Path -LiteralPath $next)) { throw "Next.js not installed. Run 'npm install' in $app" }
  if (-not (Test-Path -LiteralPath (Join-Path $app '.next\BUILD_ID'))) { throw "No production build. Run 'npm run build' in $app" }
  if (-not (Test-Path -LiteralPath (Join-Path $app '.env.local'))) { throw "Settings file missing: $app\.env.local" }
  if (Test-Port $Port) { Write-Log "SKIPPED  something is already running on port $Port"; exit 0 }

  # Wait for PostgreSQL: at boot its service may start after this task
  $deadline = (Get-Date).AddSeconds($DbWaitSeconds)
  while (-not (Test-Port $DbPort)) {
    if ((Get-Date) -gt $deadline) { throw "PostgreSQL not reachable on port $DbPort after $DbWaitSeconds seconds" }
    Start-Sleep -Seconds 5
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
  Write-Log "STOPPED  exit code $($p.ExitCode)"
  exit $p.ExitCode
}
catch {
  Write-Log "FAILED  $($_.Exception.Message)"
  exit 1
}
