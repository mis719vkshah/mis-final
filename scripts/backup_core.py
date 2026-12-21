"""Logic for the backup GUI: settings, drive checks, log status, running backups, the Windows task.

The real backup work is done by backup-db.ps1 (pg_dump + check + clean-up).
The nightly run is a Windows scheduled task (register-backup-task.ps1), so backups
keep happening when this window is closed or nobody is logged in.
"""
import ctypes
import json
import os
import re
import subprocess
from ctypes import wintypes
from datetime import datetime
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parent
APP = SCRIPTS.parent
LOG = APP / 'logs' / 'backup-log.txt'
SETTINGS_FILE = APP / 'backup-settings.json'
TASK = 'MIS Checklist DB Backup'
DEFAULTS = {'backup_dir': r'D:\Backups\mis', 'copy_to': '', 'time': '23:00', 'keep_days': 30}
NO_WINDOW = 0x08000000  # CREATE_NO_WINDOW
DRIVE_KINDS = {2: 'External / USB drive', 3: 'Disk', 4: 'Network drive', 5: 'CD/DVD', 6: 'RAM disk'}


def load_settings():
    s = dict(DEFAULTS)
    try:
        s.update(json.loads(SETTINGS_FILE.read_text(encoding='utf-8')))
    except (OSError, ValueError):
        pass
    return s


def save_settings(s):
    SETTINGS_FILE.write_text(json.dumps(s, indent=2), encoding='utf-8')


def drive_info(path):
    """Returns (ok, text) describing where a folder lives. ok=False means it cannot be used."""
    path = (path or '').strip()
    if not path:
        return False, 'No folder chosen'
    if '"' in path:
        return False, 'Folder name cannot contain "'
    drive, _ = os.path.splitdrive(path)
    if path.startswith('\\\\'):
        return False, 'Network folders are not supported - choose a local or external drive'
    if not re.fullmatch(r'[A-Za-z]:', drive or '') or not os.path.isabs(path):
        return False, 'Use a full folder path starting with a drive letter, e.g. E:\\MIS Backups'
    try:
        path.encode('mbcs', 'strict')
    except UnicodeEncodeError:
        return False, 'Use English letters/numbers in the folder name (backup tools cannot write this name)'
    drive = drive.upper()
    root = drive + '\\'
    if os.path.normpath(path).rstrip('\\') == drive:
        return False, f'Choose a folder on the drive, not the whole drive - e.g. {drive}\\MIS Backups'
    k32 = ctypes.windll.kernel32
    kind = k32.GetDriveTypeW(root)
    if kind == 4:
        return False, f'{drive} is a network drive - nightly backups cannot reach it'
    if kind in (0, 1) or not os.path.exists(root):
        return False, f'Drive {drive} is not connected'
    label = ctypes.create_unicode_buffer(261)
    k32.GetVolumeInformationW(root, label, 261, None, None, None, None, 0)
    target = ctypes.create_unicode_buffer(1024)
    k32.QueryDosDeviceW(drive, target, 1024)
    if 'google drive' in label.value.lower() or 'onedrive' in label.value.lower():
        return False, f'{drive} is {label.value} - nightly backups cannot reach it. Use a local or external drive'
    if target.value.startswith('\\??\\'):
        return False, f'{drive} is a shortcut drive (subst) - nightly backups cannot reach it'
    free_gb = ctypes.c_ulonglong(0)
    ctypes.windll.kernel32.GetDiskFreeSpaceExW(root, None, None, ctypes.byref(free_gb))
    return True, f'{DRIVE_KINDS.get(kind, "Drive")} {drive} - {free_gb.value / 1024**3:.1f} GB free'


def check_settings(s, need_copy=True):
    """Returns an error message, or None if the settings can be used."""
    ok, msg = drive_info(s['backup_dir'])
    if not ok:
        return 'Backup folder: ' + msg
    if need_copy and s['copy_to'].strip():
        ok, msg = drive_info(s['copy_to'])
        if not ok:
            return 'Second copy: ' + msg
        if os.path.normcase(os.path.abspath(s['copy_to'])) == os.path.normcase(os.path.abspath(s['backup_dir'])):
            return 'Second copy must be a different folder from the backup folder'
    if not re.fullmatch(r'([01]\d|2[0-3]):[0-5]\d', s['time']):
        return 'Daily time must look like 23:00 (24-hour clock)'
    try:
        days = int(s['keep_days'])
    except (TypeError, ValueError):
        days = 0
    if not 1 <= days <= 3650:
        return 'Days to keep must be a number between 1 and 3650'
    return None


def read_status():
    """Last backup result from the central log: dict(state, when, text, last_ok) or None."""
    try:
        lines = LOG.read_text(encoding='utf-8-sig', errors='replace').splitlines()
    except OSError:
        return None
    result, last_ok = None, None
    for line in lines:
        m = re.match(r'(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)\s+(OK|FAILED|WARNING)\s+(.*)', line)
        if not m:
            continue
        try:
            when = datetime.strptime(m.group(1), '%Y-%m-%d %H:%M:%S')
        except ValueError:
            continue  # damaged line: skip it rather than stop the window opening
        if m.group(2) == 'WARNING':
            if result and result['state'] != 'FAILED':
                result['state'], result['text'] = 'WARNING', result['text'] + '\n' + m.group(3)
        else:
            result = {'state': m.group(2), 'when': when, 'text': m.group(3)}
            if m.group(2) == 'OK':
                last_ok = when
    if result:
        result['last_ok'] = last_ok
    return result


def list_backups(folder):
    try:
        files = [p for p in Path(folder).glob('mis_db_*.dump') if p.is_file()]
    except OSError:
        return []
    return sorted(files, key=lambda p: p.stat().st_mtime, reverse=True)


def run_backup(s):
    """Runs backup-db.ps1 now, as the logged-in user. Returns (ok, output text)."""
    args = ['powershell.exe', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', str(SCRIPTS / 'backup-db.ps1'),
            '-BackupDir', s['backup_dir'].strip(), '-KeepDays', str(int(s['keep_days']))]
    if s['copy_to'].strip():
        args += ['-CopyTo', s['copy_to'].strip()]
    try:
        p = subprocess.run(args, capture_output=True, text=True, timeout=1800, creationflags=NO_WINDOW)
    except subprocess.TimeoutExpired:
        return False, 'Backup took longer than 30 minutes and was stopped'
    return p.returncode == 0, (p.stdout + p.stderr).strip()


def read_task():
    """Returns dict(next, result, args) for the scheduled task, or None if it does not exist."""
    ps = (f"$t = Get-ScheduledTask -TaskName '{TASK}' -ErrorAction SilentlyContinue; if ($t) {{ "
          "$i = $t | Get-ScheduledTaskInfo; $n = if ($i.NextRunTime) { $i.NextRunTime.ToString('yyyy-MM-dd HH:mm') } else { '' }; "
          "[pscustomobject]@{ next = $n; result = $i.LastTaskResult; args = $t.Actions[0].Arguments; "
          "state = [string]$t.State; start = [string]$t.Triggers[0].StartBoundary } | ConvertTo-Json -Compress }")
    try:
        p = subprocess.run(['powershell.exe', '-NoProfile', '-Command', ps], capture_output=True, text=True,
                           timeout=60, creationflags=NO_WINDOW)
        return json.loads(p.stdout) if p.stdout.strip() else None
    except (subprocess.TimeoutExpired, ValueError):
        return None


# Task Scheduler results that are not failures: success, task running, never run yet
_TASK_OK = {0, 0x41301, 0x41303}


def task_problem(task, s):
    """Compares the Windows task with the settings shown. Returns (colour, message) for the schedule line."""
    if not task:
        return 'red', 'Nightly backup: NOT SCHEDULED - choose settings and click "Save schedule".'
    nxt = task.get('next') or 'unknown'
    if (task.get('state') or '').lower() == 'disabled':
        return 'red', 'Nightly backup: TURNED OFF in Windows Task Scheduler - click "Save schedule" to turn it on.'
    result = task.get('result')
    if isinstance(result, int) and result not in _TASK_OK:
        return 'red', f'Nightly backup: last run FAILED (code {result}) - see Status above. Next run {nxt}.'
    want = f'-BackupDir "{_q(s["backup_dir"])}" -KeepDays {int(s["keep_days"])}'
    if s['copy_to'].strip():
        want += f' -CopyTo "{_q(s["copy_to"])}"'
    args = task.get('args') or ''
    start = task.get('start') or ''
    if not args.endswith(want) or (len(start) >= 16 and start[11:16] != s['time']):
        return 'orange', ('Nightly backup uses DIFFERENT settings from the ones shown here - '
                          'click "Save schedule" to update it.')
    return 'green', f'Nightly backup: scheduled daily at {s["time"]} - next run {nxt}.'


class _ShellExecuteInfo(ctypes.Structure):
    _fields_ = [('cbSize', wintypes.DWORD), ('fMask', wintypes.ULONG), ('hwnd', wintypes.HWND),
                ('lpVerb', wintypes.LPCWSTR), ('lpFile', wintypes.LPCWSTR), ('lpParameters', wintypes.LPCWSTR),
                ('lpDirectory', wintypes.LPCWSTR), ('nShow', ctypes.c_int), ('hInstApp', wintypes.HINSTANCE),
                ('lpIDList', ctypes.c_void_p), ('lpClass', wintypes.LPCWSTR), ('hkeyClass', wintypes.HKEY),
                ('dwHotKey', wintypes.DWORD), ('hIcon', wintypes.HANDLE), ('hProcess', wintypes.HANDLE)]


def save_schedule(s):
    """Registers the nightly task as SYSTEM. Shows the Windows admin prompt. Returns (ok, message)."""
    params = (f'-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{SCRIPTS / "register-backup-task.ps1"}" '
              f'-Time {s["time"]} -BackupDir "{_q(s["backup_dir"])}" -KeepDays {int(s["keep_days"])}')
    if s['copy_to'].strip():
        params += f' -CopyTo "{_q(s["copy_to"])}"'
    info = _ShellExecuteInfo(cbSize=ctypes.sizeof(_ShellExecuteInfo), fMask=0x40, lpVerb='runas',
                             lpFile='powershell.exe', lpParameters=params, nShow=0)
    if not ctypes.windll.shell32.ShellExecuteExW(ctypes.byref(info)):
        if ctypes.GetLastError() == 1223:
            return False, 'Cancelled at the Windows admin prompt - schedule not changed'
        return False, f'Could not start the admin step (Windows error {ctypes.GetLastError()})'
    k32 = ctypes.windll.kernel32
    k32.WaitForSingleObject.argtypes = [wintypes.HANDLE, wintypes.DWORD]
    k32.GetExitCodeProcess.argtypes = [wintypes.HANDLE, ctypes.POINTER(wintypes.DWORD)]
    k32.CloseHandle.argtypes = [wintypes.HANDLE]
    k32.WaitForSingleObject(info.hProcess, 120000)
    code = wintypes.DWORD()
    k32.GetExitCodeProcess(info.hProcess, ctypes.byref(code))
    k32.CloseHandle(info.hProcess)
    if code.value != 0:
        return False, f'Saving the schedule failed (code {code.value})'
    return True, f'Nightly backup scheduled at {s["time"]}'


def _q(path):
    """Folder for a quoted command-line argument: no trailing \\ (it would escape the quote)."""
    path = path.strip().rstrip('\\')
    return path + '\\.' if path.endswith(':') else path
