# SPDX-FileCopyrightText: syuilo and misskey-project
# SPDX-License-Identifier: AGPL-3.0-only

"""Run from the backup root. Only daily.sh may apply, under its existing lock."""
import argparse
import datetime
import fcntl
import os
from pathlib import Path
import re
import shutil
import subprocess


def plan(root):
    if not root.is_dir() or root.is_symlink():
        raise RuntimeError('invalid backup directory')
    latest = {}
    copies = []
    for path in sorted(root.iterdir(), reverse=True):
        if not re.fullmatch(r'[0-9]{8}T[0-9]{6}Z', path.name):
            continue
        marker = path / '.rc2-managed'
        if path.is_symlink() or not path.is_dir() or not marker.is_file() or marker.is_symlink():
            continue
        day = datetime.datetime.strptime(path.name, '%Y%m%dT%H%M%SZ').date()
        if len(latest) < 7:
            latest.setdefault(day, path)
        copies.append(path)
    # Keep the most recent copy on each date, plus the last two upgrade points.
    # Never rotate a burst of backups until it has aged at least one full day.
    keep = set(latest.values())
    upgrades = [p for p in copies if os.path.lexists(p / '.upgrade')]
    keep.update(upgrades[:2])
    if copies:
        newest = datetime.datetime.strptime(copies[0].name, '%Y%m%dT%H%M%SZ')
        cutoff = (newest - datetime.timedelta(days=1)).strftime('%Y%m%dT%H%M%SZ')
        keep.update(p for p in copies if p.name >= cutoff)
    for path in copies:
        if os.path.lexists(path / '.keep'):
            keep.add(path)
    return sorted(keep), sorted(set(copies) - keep)


def verify(path):
    names = ['db.dump', 'runtime.tar.gz', 'redis.rdb', 'old-code']
    for name in names + ['SHA256SUMS']:
        file = path / name
        if file.is_symlink() or not file.is_file() or not file.stat().st_size:
            raise RuntimeError('incomplete copy')
    lines = (path / 'SHA256SUMS').read_text().splitlines()
    if len(lines) != len(names) or any(not re.fullmatch('[a-f0-9]{64}  ' + re.escape(name), line)
                                       for line, name in zip(lines, names)):
        raise RuntimeError('unexpected checksum format')
    subprocess.run(['sha256sum', '--quiet', '--strict', '-c', 'SHA256SUMS'], cwd=path, check=True)


def run(root, apply=False):
    keep, expired = plan(root)
    print('backup rotation: kept', len(keep), 'expired', len(expired))
    if not expired or not apply:
        return
    for path in keep + expired:
        verify(path)
    if plan(root) != (keep, expired):
        raise RuntimeError('backup inventory changed')
    for path in expired:
        if os.path.lexists(path / '.keep') or os.path.lexists(root / 'PAUSE'):
            return
        names = {p.name for p in path.iterdir()}
        if '.upgrade' in names and (path / '.upgrade').is_file():
            names.remove('.upgrade')
        if names != set(
                '.rc2-managed SHA256SUMS check.log db.dump old-code redis.rdb runtime.tar.gz units'.split()):
            raise RuntimeError('unknown backup layout')
        if not (path / 'units').is_dir() or any(p.is_symlink() for p in path.rglob('*')):
            raise RuntimeError('unsafe backup layout')
    for path in expired:
        if os.path.lexists(path / '.keep') or os.path.lexists(root / 'PAUSE'):
            return
        shutil.rmtree(path)
        print('expired backup removed', path.name)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--apply', action='store_true')
    args = parser.parse_args()
    if args.apply:
        lock = Path('.prep-backup.lock')
        if lock.is_symlink() or not os.path.samestat(lock.stat(), os.fstat(9)):
            raise RuntimeError('missing backup lock')
        fcntl.flock(9, fcntl.LOCK_EX | fcntl.LOCK_NB)
    run(Path('daily'), args.apply)
