<#
  Backs up the checklist database to a .dump file, checks the file can be read,
  and removes backups older than KeepDays (always keeping the newest KeepMin).

  Run by hand (PowerShell):
    powershell -NoProfile -ExecutionPolicy Bypass -File "D:\Download\deep\mis2\checklist-app\scripts\backup-db.ps1"

  Optional settings, e.g.:  -BackupDir "E:\Backups\mis"  -KeepDays 60  -CopyTo "F:\MIS backups"
  (Use local or external drives. The nightly task runs as SYSTEM, which cannot see network
  drives or Google Drive's G: drive.)  KeepDays/KeepMin clean-up applies to both folders.

  The database name and password come from checklist-app\.env.local (DATABASE_URL).
  No password is stored in this file. Every run writes one line to backup-log.txt.
  Restore:  pg_restore -h localhost -U postgres -d <new empty database> <file>.dump
#>
param(
  [string]$BackupDir = 'D:\Backups\mis',
  [int]$KeepDays = 30,
  [int]$KeepMin = 7,
  [string]$CopyTo = '',
  [string]$EnvFile = (Join-Path $PSScriptRoot '..\.env.local')
)

$ErrorActionPreference = 'Stop'
# Central log in <app>\logs\ : always reachable, even when BackupDir is on an unplugged drive.
# The backup GUI reads its status from this file.
$appLogDir = Join-Path (Split-Path $PSScriptRoot -Parent) 'logs'
New-Item -ItemType Directory -Force -Path $appLogDir | Out-Null
$appLog = Join-Path $appLogDir 'backup-log.txt'
$log = $null

function Write-Log([string]$msg) {
  $line = '{0}  {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $msg
  Write-Output $line
  Add-Content -Path $appLog -Value $line -Encoding UTF8
  if ($log) { try { Add-Content -Path $log -Value $line -Encoding UTF8 } catch {} }
}

# Runs a PostgreSQL tool; returns its output. Does not stop on its warnings, only on a failed exit code.
function Invoke-PgTool([string]$exe, [string[]]$arguments) {
  $old = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try { $out = & $exe @arguments 2>&1 | ForEach-Object { "$_" } }
  finally { $ErrorActionPreference = $old }
  if ($LASTEXITCODE -ne 0) { throw ("{0} failed (exit {1}): {2}" -f (Split-Path $exe -Leaf), $LASTEXITCODE, (($out | Select-Object -Last 3) -join ' ')) }
  return $out
}

$partial = $null
try {
  if ($KeepDays -lt 1 -or $KeepMin -lt 1) { throw 'KeepDays and KeepMin must be at least 1' }
  $qual = Split-Path -Qualifier $BackupDir -ErrorAction SilentlyContinue
  if ($qual -and -not (Test-Path -LiteralPath "$qual\")) { throw "Drive $qual is not connected (backup folder $BackupDir)" }
  # (New-Item fails on a drive root like E:\, so only create the folder when it is missing)
  if (-not (Test-Path -LiteralPath $BackupDir)) { New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null }
  $log = Join-Path $BackupDir 'backup-log.txt'

  # 1. PostgreSQL tools: newest installed version
  $dumpExe = Get-ChildItem 'C:\Program Files\PostgreSQL\*\bin\pg_dump.exe' -ErrorAction SilentlyContinue |
    Where-Object { $_.Directory.Parent.Name -match '^\d+$' } |
    Sort-Object { [int]$_.Directory.Parent.Name } -Descending | Select-Object -First 1
  if (-not $dumpExe) { throw 'pg_dump.exe not found under C:\Program Files\PostgreSQL' }
  $restoreExe = Join-Path $dumpExe.DirectoryName 'pg_restore.exe'

  # 2. Connection details from .env.local
  if (-not (Test-Path -LiteralPath $EnvFile)) { throw "Settings file not found: $EnvFile" }
  $line = Get-Content -LiteralPath $EnvFile | Where-Object { $_ -match '^\s*DATABASE_URL\s*=' } | Select-Object -First 1
  if (-not $line) { throw "DATABASE_URL not found in $EnvFile" }
  $url = ($line -replace '^\s*DATABASE_URL\s*=\s*', '').Trim().Trim('"').Trim("'")
  $uri = [System.Uri]$url
  if ($uri.Scheme -notin @('postgres', 'postgresql')) { throw 'DATABASE_URL is not a postgresql:// address' }
  $userInfo = $uri.UserInfo.Split(':', 2)
  $dbUser = [System.Uri]::UnescapeDataString($userInfo[0])
  $dbPass = if ($userInfo.Count -gt 1) { [System.Uri]::UnescapeDataString($userInfo[1]) } else { '' }
  $dbName = [System.Uri]::UnescapeDataString($uri.AbsolutePath.TrimStart('/'))
  $dbHost = $uri.Host
  $dbPort = if ($uri.Port -gt 0) { $uri.Port } else { 5432 }
  if ($dbName -notmatch '^[A-Za-z0-9_]+$') { throw "Unexpected database name in DATABASE_URL: '$dbName'" }
  if ($dbUser -notmatch '^[A-Za-z0-9_]+$') { throw 'Unexpected user name in DATABASE_URL' }

  # 3. Dump to a .partial file first, so a half-written file never looks like a backup
  $stamp = Get-Date -Format 'yyyy-MM-dd_HHmmss'
  $final = Join-Path $BackupDir ("{0}_{1}.dump" -f $dbName, $stamp)
  $partial = "$final.partial"
  $env:PGPASSWORD = $dbPass
  Invoke-PgTool $dumpExe.FullName @('-h', $dbHost, '-p', "$dbPort", '-U', $dbUser, '-Fc', '-f', $partial, $dbName) | Out-Null

  # 4. Check the file is a readable backup with table data in it
  $listing = Invoke-PgTool $restoreExe @('-l', $partial)
  $tables = @($listing | Where-Object { $_ -match ' TABLE DATA ' }).Count
  if ($tables -lt 1) { throw 'Backup file has no table data' }
  Move-Item -LiteralPath $partial -Destination $final
  $partial = $null
  $sizeKb = [math]::Round((Get-Item -LiteralPath $final).Length / 1KB)
  Write-Log ("OK  {0}  ({1} KB, {2} tables)" -f (Split-Path $final -Leaf), $sizeKb, $tables)

  # 5. Optional second copy (e.g. external drive)
  $copied = $false
  if ($CopyTo) {
    try {
      $cq = Split-Path -Qualifier $CopyTo -ErrorAction SilentlyContinue
      if ($cq -and -not (Test-Path -LiteralPath "$cq\")) { throw "drive $cq is not connected" }
      if (-not (Test-Path -LiteralPath $CopyTo)) { New-Item -ItemType Directory -Force -Path $CopyTo | Out-Null }
      Copy-Item -LiteralPath $final -Destination $CopyTo -Force
      $copied = $true
      Write-Log "    copied to $CopyTo"
    } catch { Write-Log "WARNING  copy to $CopyTo failed: $($_.Exception.Message)" }
  }

  # 6. Remove old backups of this database in both folders: older than KeepDays, but always keep
  #    the newest KeepMin. The backup is already safe, so a file that cannot be removed is a WARNING.
  $cutoff = (Get-Date).AddDays(-$KeepDays)
  $folders = @($BackupDir) + $(if ($copied) { @($CopyTo) } else { @() })
  foreach ($dir in $folders) {
    $old = Get-ChildItem -LiteralPath $dir -File |
      Where-Object { $_.Name -match ('^' + [regex]::Escape($dbName) + '_\d{4}-\d{2}-\d{2}_\d{4,6}\.dump$') } |
      Sort-Object LastWriteTime -Descending | Select-Object -Skip $KeepMin |
      Where-Object { $_.LastWriteTime -lt $cutoff }
    foreach ($f in $old) {
      try {
        Remove-Item -LiteralPath $f.FullName -Force
        Write-Log "    removed old backup $($f.FullName)"
      } catch { Write-Log "WARNING  could not remove old backup $($f.FullName): $($_.Exception.Message)" }
    }
  }
  Get-ChildItem -LiteralPath $BackupDir -Filter '*.dump.partial' -File |
    Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-1) } | Remove-Item -ErrorAction SilentlyContinue
  exit 0
}
catch {
  if ($partial -and (Test-Path -LiteralPath $partial)) { Remove-Item -LiteralPath $partial -ErrorAction SilentlyContinue }
  Write-Log "FAILED  $($_.Exception.Message)"
  exit 1
}
finally {
  Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
}
