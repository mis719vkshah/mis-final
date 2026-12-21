"""MIS Checklist - Database Backup. Double-click to open.

Shows whether backups are working, runs one on demand, and sets the nightly schedule.
The nightly backup is a Windows scheduled task: it runs even when this window is closed.
"""
import os
import sys
import threading
import tkinter as tk
from datetime import datetime
from tkinter import filedialog, messagebox, ttk

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import backup_core as core  # noqa: E402

STALE_HOURS = 26
COLOURS = {'OK': '#1a7f37', 'WARNING': '#b26a00', 'FAILED': '#c62828', 'NONE': '#c62828'}


class BackupApp:
    def __init__(self, root):
        self.root = root
        root.title('MIS Checklist - Database Backup')
        root.minsize(640, 560)
        s = core.load_settings()
        self.v = {k: tk.StringVar(value=str(s[k])) for k in core.DEFAULTS}
        pad = {'padx': 10, 'pady': 6}

        # Status
        box = ttk.LabelFrame(root, text='Status')
        box.pack(fill='x', **pad)
        self.state_lbl = tk.Label(box, font=('Segoe UI', 14, 'bold'), anchor='w')
        self.state_lbl.pack(fill='x', padx=8, pady=(6, 0))
        self.detail_lbl = ttk.Label(box, anchor='w', justify='left', wraplength=600)
        self.detail_lbl.pack(fill='x', padx=8)
        self.task_lbl = tk.Label(box, anchor='w', justify='left')
        self.task_lbl.pack(fill='x', padx=8, pady=(0, 6))

        # Settings
        box = ttk.LabelFrame(root, text='Settings')
        box.pack(fill='x', **pad)
        box.columnconfigure(1, weight=1)
        self.info = {}
        for row, (key, label) in enumerate([('backup_dir', 'Backup folder'), ('copy_to', 'Second copy (optional)')]):
            ttk.Label(box, text=label).grid(row=row * 2, column=0, sticky='w', padx=8, pady=(6, 0))
            ttk.Entry(box, textvariable=self.v[key]).grid(row=row * 2, column=1, sticky='ew', pady=(6, 0))
            ttk.Button(box, text='Browse...', command=lambda k=key: self.browse(k)).grid(row=row * 2, column=2, padx=4, pady=(6, 0))
            if key == 'copy_to':
                ttk.Button(box, text='Clear', command=lambda: self.v['copy_to'].set('')).grid(row=2, column=3, padx=(0, 8), pady=(6, 0))
            self.info[key] = tk.Label(box, anchor='w', font=('Segoe UI', 9))
            self.info[key].grid(row=row * 2 + 1, column=1, columnspan=3, sticky='w')
            self.v[key].trace_add('write', lambda *_, k=key: self.show_drive(k))
        line = ttk.Frame(box)
        line.grid(row=4, column=0, columnspan=4, sticky='w', padx=8, pady=6)
        ttk.Label(line, text='Daily backup time (24h)').pack(side='left')
        ttk.Entry(line, textvariable=self.v['time'], width=7).pack(side='left', padx=(6, 20))
        ttk.Label(line, text='Delete backups older than (days)').pack(side='left')
        ttk.Spinbox(line, from_=1, to=3650, textvariable=self.v['keep_days'], width=6).pack(side='left', padx=6)
        ttk.Label(box, text='Applies to both folders. The newest 7 backups are always kept. Saved settings take effect at night only after "Save schedule".', font=('Segoe UI', 8)).grid(
            row=5, column=0, columnspan=4, sticky='w', padx=8, pady=(0, 6))

        # Buttons
        bar = ttk.Frame(root)
        bar.pack(fill='x', padx=10)
        self.btn_now = ttk.Button(bar, text='Back up now', command=self.backup_now)
        self.btn_now.pack(side='left')
        self.btn_sched = ttk.Button(bar, text='Save schedule', command=self.save_schedule)
        self.btn_sched.pack(side='left', padx=8)
        self.busy_lbl = ttk.Label(bar, foreground='#555')
        self.busy_lbl.pack(side='left', padx=8)

        # Backup list
        box = ttk.LabelFrame(root, text='Backups in the backup folder (newest first)')
        box.pack(fill='both', expand=True, **pad)
        self.tree = ttk.Treeview(box, columns=('date', 'size'), height=8)
        self.tree.heading('#0', text='File')
        self.tree.heading('date', text='Made on')
        self.tree.heading('size', text='Size')
        self.tree.column('#0', width=300)
        self.tree.column('date', width=150)
        self.tree.column('size', width=80, anchor='e')
        self.tree.pack(fill='both', expand=True, padx=8, pady=(6, 0))
        line = ttk.Frame(box)
        line.pack(fill='x', padx=8, pady=6)
        ttk.Button(line, text='Open folder', command=self.open_folder).pack(side='left')
        ttk.Button(line, text='Refresh', command=self.refresh).pack(side='left', padx=8)

        for k in ('backup_dir', 'copy_to'):
            self.show_drive(k)
        self.refresh()

    # ---- helpers -------------------------------------------------------------
    def settings(self):
        return {k: self.v[k].get().strip() for k in core.DEFAULTS}

    def show_drive(self, key):
        path = self.v[key].get().strip()
        if key == 'copy_to' and not path:
            self.info[key].config(text='Not used', fg='#555')
            return
        ok, msg = core.drive_info(path)
        self.info[key].config(text=('OK  ' if ok else 'X  ') + msg, fg='#1a7f37' if ok else '#c62828')

    def browse(self, key):
        folder = filedialog.askdirectory(initialdir=self.v[key].get() or 'C:\\', title='Choose a folder')
        if folder:
            folder = os.path.normpath(folder)
            if len(folder.rstrip('\\')) == 2:  # whole drive picked (e.g. E:\) - use a folder on it
                folder = folder.rstrip('\\') + '\\MIS Backups'
            self.v[key].set(folder)

    def open_folder(self):
        folder = self.v['backup_dir'].get().strip()
        if os.path.isdir(folder):
            os.startfile(folder)
        else:
            messagebox.showwarning('Backup', f'Folder not found:\n{folder}')

    def set_busy(self, text):
        state = 'disabled' if text else 'normal'
        self.btn_now.config(state=state)
        self.btn_sched.config(state=state)
        self.busy_lbl.config(text=text)

    def in_background(self, busy_text, work, done):
        self.set_busy(busy_text)

        def run():
            try:
                result = work()
            except Exception as e:  # never leave the buttons disabled
                result = (False, f'Unexpected error: {e}')
            self.root.after(0, lambda: (self.set_busy(''), done(result)))
        threading.Thread(target=run, daemon=True).start()

    # ---- actions -------------------------------------------------------------
    def refresh(self):
        st = core.read_status()
        if not st:
            self.state_lbl.config(text='No backup yet', fg=COLOURS['NONE'])
            self.detail_lbl.config(text='Click "Back up now" to make the first one.')
        else:
            text, colour = st['state'], COLOURS[st['state']]
            age = (datetime.now() - st['last_ok']).total_seconds() / 3600 if st['last_ok'] else None
            if st['state'] != 'FAILED' and age is not None and age > STALE_HOURS:
                text, colour = 'OUT OF DATE', COLOURS['FAILED']
            last_ok = st['last_ok'].strftime('%d %b %Y %H:%M') if st['last_ok'] else 'never'
            self.state_lbl.config(text=f'{text}   (last run {st["when"]:%d %b %Y %H:%M})', fg=colour)
            self.detail_lbl.config(text=f'{st["text"]}\nLast good backup: {last_ok}')
        self.tree.delete(*self.tree.get_children())
        for p in core.list_backups(self.v['backup_dir'].get().strip()):
            stt = p.stat()
            self.tree.insert('', 'end', text=p.name, values=(
                datetime.fromtimestamp(stt.st_mtime).strftime('%d %b %Y %H:%M'), f'{stt.st_size / 1024:,.0f} KB'))
        self.task_lbl.config(text='Checking the nightly schedule...', fg='#555')
        threading.Thread(target=lambda: self.root.after(0, self.show_task, core.read_task()), daemon=True).start()

    def show_task(self, task):
        colour, msg = core.task_problem(task, core.load_settings())
        self.task_lbl.config(text=msg, fg={'red': '#c62828', 'orange': '#b26a00', 'green': '#1a7f37'}[colour])

    def backup_now(self):
        s = self.settings()
        err = core.check_settings(s)
        if err:
            messagebox.showerror('Backup', err)
            return
        core.save_settings(s)

        def done(result):
            ok, out = result
            self.refresh()
            (messagebox.showinfo if ok else messagebox.showerror)('Backup', out[-1500:] or ('Done' if ok else 'Failed'))
        self.in_background('Backing up... please wait', lambda: core.run_backup(s), done)

    def save_schedule(self):
        s = self.settings()
        err = core.check_settings(s)
        if err:
            messagebox.showerror('Schedule', err)
            return
        core.save_settings(s)

        def done(result):
            ok, msg = result
            self.refresh()
            (messagebox.showinfo if ok else messagebox.showerror)('Schedule', msg)
        self.in_background('Waiting for the Windows admin prompt...', lambda: core.save_schedule(s), done)


if __name__ == '__main__':
    try:
        import ctypes
        ctypes.windll.shcore.SetProcessDpiAwareness(1)
    except (AttributeError, OSError):
        pass
    root = tk.Tk()
    BackupApp(root)
    root.mainloop()
