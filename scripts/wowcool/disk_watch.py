# SPDX-FileCopyrightText: syuilo and misskey-project
# SPDX-License-Identifier: AGPL-3.0-only

"""Hourly telemetry only. Never invoke retention, restart services or change data."""
import datetime as dt
import fcntl
import json
import os
from pathlib import Path
import subprocess
import time

MIB = 1024 ** 2
HOUR = 3600
HOME = Path.home()
ROOT = HOME / 'wowcool-prep/rc2'
STATE = ROOT / 'retention'


def warnings(row, history):
    alerts = []
    if row['free'] < 6200:
        alerts.append('low-space')
    if row['inode_pct'] < 15:
        alerts.append('low-inodes')
    for key in ('guard', 'backup', 'cleanup', 'limited'):
        if not row[key]:
            alerts.append(key)
    for hours, limit in [(1, 512), (24, 1536)]:
        prior = [p for p in history if abs(row['time'] - p['time'] - hours * HOUR) <= 900]
        if prior and prior[-1]['free'] - row['free'] >= limit:
            alerts.append(f'growth-{hours}h')
    return alerts


def sample(now):
    disk = os.statvfs(HOME)
    daily = HOME / 'misskey-backups/daily'
    latest = max((p.name for p in daily.glob('????????T??????Z')
                  if (p / '.rc2-managed').is_file() and (p / 'SHA256SUMS').is_file()), default=None)
    stamp = dt.datetime.strptime(latest, '%Y%m%dT%H%M%SZ').replace(tzinfo=dt.timezone.utc).timestamp() if latest else 0
    logs = list(STATE.glob('run-[1-7].log'))
    log = max(logs, key=lambda p: p.stat().st_mtime) if logs else None
    guard = Path('/run/wowcool-disk-guard/check')
    pid = int(subprocess.check_output(['systemctl', 'show', 'misskey', '-p', 'MainPID', '--value'], timeout=5))
    env = Path(f'/proc/{pid}/environ').read_bytes().split(b'\0') if pid else []
    return dict(time=now, free=disk.f_bavail * disk.f_frsize // MIB,
                inode_pct=100 * disk.f_favail // disk.f_files, pid=pid,
                limited=b'WOWCOOL_LIMITED_FEDERATION=1' in env,
                guard=guard.exists() and now - guard.stat().st_mtime < 900,
                backup=0 <= now - stamp < 30 * HOUR,
                cleanup=bool(log and now - log.stat().st_mtime < 30 * HOUR
                             and log.read_text().rstrip().endswith('OK')))


def main():
    os.umask(0o077)
    with (STATE / 'watch.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        path = STATE / 'disk.json'
        history = json.loads(path.read_text()) if path.exists() else []
        row = sample(int(time.time()))
        row['alerts'] = warnings(row, history)
        temp = path.with_suffix('.next')
        temp.write_text(json.dumps((history + [row])[-744:], indent=1) + '\n')
        os.replace(temp, path)
        print(json.dumps(row))
        if row['alerts']:
            subprocess.run(['logger', '-p', 'user.warning', '-t', 'wowcool-capacity',
                            json.dumps(row)], check=True)


if __name__ == '__main__':
    main()
