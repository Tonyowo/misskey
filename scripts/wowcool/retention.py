# SPDX-FileCopyrightText: syuilo and misskey-project
# SPDX-License-Identifier: AGPL-3.0-only

"""Retention for the WowCool rc2 incremental Vite deployment layout. Dry by default."""
import argparse
import fcntl
import hashlib
import json
import os
import re
import stat
import subprocess
import tarfile
import time
from pathlib import Path

DAY = 86400
GRACE = 7 * DAY
ANCHOR = '73b50769a408aa3ca6981c74f5dba933791896418eaccd2818e708557c61974c'
P = Path.home() / 'wowcool-prep/rc2'
V = Path.home() / 'wowcool-releases/home-local-20261219T204318Z/built/_frontend_vite_'
BATCH = 10000
BASE_INVENTORY = 'c804ece12df1e238cddd85c7dcf2687d3544d22a83771a7d746541d5baffa188'
# Fixed snapshot of the previous release root, never collect or compact these.
LEGACY = frozenset('''
align-1218 archive-1217 auth-1219b cast-1218 compose-1217 creation-1218 daily-1218
ep-1218 feed-1218 feedback-1218 fine-1218 gate-1218 genre-1218 genre2-1218 govern-1218
groups-1218 icons-1218 limited-1218 nav-final-1218 polish-1217 post-tools-1218 prefs-1218
profile-1218 publictest-1219 quick-icons-1217 rest-1218 review-1218 review2-1218
sidebar-1218 simple-1218 skin-1218 social-1218 social2-1218 staticnav-1218 theme-1217
unified-b1061c198d65 welcome-1218
'''.split())
LEGACY_HASH = '43a28e4fc912d3f903c98c2d3ce0fb1d1ff780121b29aa71b561b5415d88b9e1'
CATALOG = 'catalog-' + ANCHOR + '.json'


def require(condition, reason):
    if not condition:
        raise RuntimeError(reason)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def check(path):
    s = path.lstat()
    require(stat.S_ISREG(s.st_mode) and s.st_uid == os.getuid()
            and path.parent.resolve() == path.parent, f'unsafe file {path}')
    return s


def stamp(path):
    s = check(path)
    return s.st_dev, s.st_ino, s.st_size, s.st_mtime_ns, s.st_nlink


def read(path):
    check(path)
    return path.read_bytes()


def indexes(root):
    files = [*root.glob('*/candidate/old.json'), *root.glob('*/candidate/new.json'), *root.glob('*/candidate/manifest.json'),
             *root.glob('*/previous-manifest.json'), *root.glob('*/activation.log')]
    return {p: stamp(p) for p in files}


def open_files():
    # A short-lived process can become unreadable during exec/exit. Always
    # repeat the full scan, and fail closed if access remains denied.
    for attempt in range(3):
        try:
            return scan_open_files()
        except PermissionError:
            if attempt == 2:
                raise
            time.sleep(0.2)


def scan_open_files():
    result = set()
    for proc in Path('/proc').glob('[0-9]*'):
        try:
            if proc.stat().st_uid != os.getuid():
                continue
            for fd in (proc / 'fd').iterdir():
                try:
                    result.add(os.readlink(fd))
                except FileNotFoundError:
                    pass
        except (FileNotFoundError, ProcessLookupError):
            pass
        except PermissionError:
            # Non-dumpable login helpers have user-owned /proc entries.
            # Never ignore an unreadable application process.
            if (proc / 'comm').read_text().strip() not in {'(sd-pam)', 'sshd'}:
                raise
    return result


def online(entry):
    pid = subprocess.check_output(['systemctl', 'show', 'misskey', '-p', 'MainPID',
                                   '--value'], timeout=5).strip()
    require(int(pid) > 1 and Path(f'/proc/{int(pid)}/cwd').resolve()
            == V.parents[1] / 'packages/backend', 'service root changed')
    page = subprocess.check_output(['curl', '-fsS', '--max-time', '6', '-H',
                                    'Host: wowcool.moe', 'http://127.0.0.1:3000/'])
    require(f'CLIENT_ENTRY = "{entry}"'.encode() in page, 'unexpected live entry')
    return pid


def base(k):
    return k[:-3] if k.endswith(('.gz', '.br')) else k


def inventory(directory, previous=False):
    c = directory / 'candidate'
    data = read(c / ('old.json' if previous else 'new.json'))
    files = json.loads(data)
    manifest = read(directory / 'previous-manifest.json' if previous else c / 'manifest.json')
    require(files['manifest.json'] == digest(manifest), 'manifest mismatch')
    entry = json.loads(manifest)['src/_boot_.ts']['file']
    require(entry.startswith('scripts/') and entry in files, 'entry missing')
    for key, value in files.items():
        require(re.fullmatch(r'[\w.-]+(?:/[\w.-]+)?', key) and '..' not in key
                and base(key) in files and ((key != base(key) and value is True)
                or (isinstance(value, str) and re.fullmatch('[0-9a-f]{64}', value))),
                f'invalid inventory: {directory.name}')
    return files, entry, digest(data)


def archive_hashes(directory):
    archive = directory / 'new.xz'
    if not archive.exists():
        archive = directory / 'final/new.xz'
    check(archive)
    hashes = {}
    # Stream only. Never extract a path supplied by a tar header.
    with tarfile.open(archive, 'r|xz') as t:
        for item in t:
            if item.name.endswith(('.css', '.js')):
                require(item.name not in hashes, 'duplicate archive path')
                if item.isfile():
                    hashes[item.name] = digest(t.extractfile(item).read())
                elif item.islnk():
                    require(item.linkname in hashes, 'unknown archive link')
                    hashes[item.name] = hashes[item.linkname]
    return hashes


UPLOAD_FILES = frozenset({'candidate/manifest.json', 'candidate/new.json', 'candidate/old.json',
                          'previous-manifest.json', 'new.xz', 'runtime.tgz'})


def parts_match(directory, stamps):
    for archive in (directory / 'new.xz', directory / 'source.tar.gz'):
        if not archive.exists() or check(archive).st_size != sum(st[2] for _, st in stamps):
            continue
        with archive.open('rb') as full:
            for path, st in stamps:
                if stamp(path) != st:
                    return False
                with path.open('rb') as part:
                    if any(full.read(len(chunk)) != chunk for chunk in iter(lambda: part.read(1024 * 1024), b'')):
                        break
            else:
                return not full.read(1)
    return False


def redundant_upload(directory):
    """Only the transport envelope is disposable. Never extract archive paths."""
    path = directory / 'package.tar'
    if not all((directory / k).exists() for k in UPLOAD_FILES | {'CHECKSUMS'}):
        return False
    expected = {}
    for line in read(directory / 'CHECKSUMS').decode().splitlines():
        sha, sep, name = line.partition('  ')
        if not sep or name not in UPLOAD_FILES or name in expected or not re.fullmatch('[0-9a-f]{64}', sha):
            return False
        expected[name] = sha
    if expected.keys() != UPLOAD_FILES:
        return False
    expected['CHECKSUMS'] = digest(read(directory / 'CHECKSUMS'))
    check(path)
    with tarfile.open(path, 'r:') as archive:
        for member in archive:
            if member.name not in expected or not member.isfile() or member.issparse():
                return False
            local = directory / member.name
            if check(local).st_size != member.size:
                return False
            sha = hashlib.sha256()
            with local.open('rb') as source, archive.extractfile(member) as copy:
                while chunk := source.read(1024 * 1024):
                    if copy.read(len(chunk)) != chunk:
                        return False
                    sha.update(chunk)
            if sha.hexdigest() != expected.pop(member.name):
                return False
        # Do not drop a concatenated archive or any unknown trailer.
        with path.open('rb') as data:
            data.seek(archive.offset)
            if any(any(chunk) for chunk in iter(lambda: data.read(65536), b'')):
                return False
    return not expected


def run(root, vite, live, anchor, apply=False, now=None, *,
        baseline=None, legacy=(), legacy_hash=None, catalog_name='catalog.json'):
    now = time.time() if now is None else now
    state = root / 'retention'
    require(root.resolve() == root and vite.resolve() == vite
            and state.resolve() == state and not (state / 'PAUSE').exists(), 'paused or unsafe root')
    snapshot = indexes(root)
    current = digest(read(vite / 'manifest.json'))
    catalog = state / catalog_name
    if legacy:
        listing = ''.join(f'{digest(read(root / name / "candidate/new.json"))}  {name}/candidate/new.json\n'
                          for name in sorted(legacy))
        require(digest(listing.encode()) == legacy_hash, 'legacy inventory changed')
    known = json.loads(read(catalog)) if catalog.exists() else {}
    records = {}
    identities = {}
    protected = set()
    for f in snapshot:
        if f.name != 'new.json':
            continue
        d = f.parent.parent
        if d.name in legacy:
            continue
        files, entry, fingerprint = inventory(d)
        log = d / 'activation.log'
        if log not in snapshot:
            # Never collect from a staged release. Protect pending assets too.
            protected.update(map(base, files))
            continue
        lines = read(log).decode().splitlines()
        require(lines.count('switched') == 1 and 'ActiveState=active' in lines
                and 'reverted' not in lines, f'ambiguous activation: {d.name}')
        prev = digest(read(d / 'previous-manifest.json'))
        key = files['manifest.json']
        require(key not in records, 'duplicate version')
        records[key] = (d, prev, log.stat().st_mtime, entry)
        identities[d.name] = [fingerprint, prev, key, log.stat().st_mtime_ns]
    require(all(identities.get(k) == v for k, v in known.items()), 'deployment history changed')
    order = []
    key = current
    while True:
        require(key in records and key not in order, 'broken release chain')
        order.append(key)
        if key == anchor:
            break
        key = records[key][1]
    if baseline is not None:
        files, _, fingerprint = inventory(records[anchor][0], previous=True)
        require(fingerprint == baseline and files['manifest.json'] == records[anchor][1]
                and files['manifest.json'] not in records, 'unexpected baseline')
        protected.update(map(base, files))
        for name, expected in files.items():
            if name != base(name):
                check(vite / name)
            elif name != 'manifest.json':
                require(digest(read(vite / name)) == expected, f'baseline file mismatch: {name}')
    require(len(order) + int(baseline is not None) >= 3 and len(order) == len(records), 'unexpected rollback or branch')
    entry = records[current][3]
    pid = live(entry)

    def guard():
        require(not (state / 'PAUSE').exists() and snapshot == indexes(root)
                and digest(read(vite / 'manifest.json')) == current and live(entry) == pid,
                'service or deployment changed')

    keep, expired = [], []
    for i, key in enumerate(order):
        d, _, activated, _ = records[key]
        replaced = records[order[i - 1]][2] if i else now
        require(activated <= replaced <= now, 'invalid activation order')
        if i < 3 or replaced > now - GRACE or d.name not in known:
            keep.append(d)
            files, _, _ = inventory(d)
            protected.update(map(base, files))
            for name, expected in files.items():
                if name == 'manifest.json' or base(name) != name:
                    continue
                if i < 3:
                    require(digest(read(vite / name)) == expected, f'rollback file mismatch: {name}')
                else:
                    check(vite / name)
            if i < 3:
                for name in files:
                    if name != base(name):
                        check(vite / name)
        else:
            expired.append(d)

    guard()
    print('protected:', ', '.join(d.name for d in keep), 'expired:', len(expired), flush=True)
    if apply:
        temp = state / f'catalog-{os.getpid()}.tmp'
        with temp.open('x') as out:
            json.dump(identities, out)
        temp.replace(catalog)

    # Every unlink must match the inode seen in the plan, including both hard links.
    plans = []
    for d in reversed(expired):
        files, _, _ = inventory(d)
        backup = None
        # Count only paths in this exact release, never assume extra links are ours.
        siblings = {}
        checked = {}
        for k, sha in files.items():
            if k.endswith(('.js', '.css')):
                siblings.setdefault(sha, []).append(k)

        def accounted(st, sha, ext):
            if st[4] == (1 if ext else 2):
                return True
            key = (sha, ext)
            if key not in checked:
                counts = {}
                for sibling in siblings[sha]:
                    if sibling + ext not in files:
                        continue
                    candidate = d / 'candidate' / sibling
                    public = vite / (sibling + ext)
                    if not candidate.exists() or not public.exists():
                        continue
                    inode = stamp(public)[:2]
                    if ext or stamp(candidate)[:2] == inode:
                        counts[inode] = counts.get(inode, 0) + (1 if ext else 2)
                checked[key] = counts
            return checked[key].get(st[:2]) == st[4]

        for name, expected in files.items():
            if len(plans) >= BATCH:
                break
            if name in protected or not re.fullmatch(r'[\w-]+/[\w-]+\.(js|css)', name):
                continue
            src, copy = vite / name, d / 'candidate' / name
            if not src.exists() or not copy.exists():
                continue
            pair = stamp(src)
            if pair != stamp(copy) or not accounted(pair, expected, '') or src.stat().st_mtime > now - GRACE:
                continue
            if backup is None:
                backup = archive_hashes(d)
            if backup.get(name) != expected or digest(read(src)) != expected:
                continue
            group = []
            for ext in ('.gz', '.br'):
                side = vite / (name + ext)
                if side.exists():
                    st = stamp(side)
                    if name + ext not in files or not accounted(st, expected, ext) or side.stat().st_mtime > now - GRACE:
                        break
                    group.append((side, st))
            else:
                plans.append((name, group + [(src, pair), (copy, pair)]))
        if len(plans) >= BATCH:
            break

    # Retain transport envelopes through the same rollback window as assets.
    for d in expired:
        upload = d / 'package.tar'
        if upload.exists():
            st = stamp(upload)
            if st[4] == 1 and st[3] <= (now - GRACE) * 1e9 and redundant_upload(d):
                plans.append((None, [(upload, st)]))

    # Only redundant sequential parts of a complete byte-identical archive.
    for d, _, activated, _ in records.values():
        probe = d / 'check.asset'
        if activated <= now - 2 * DAY and probe.exists():
            st = stamp(probe)
            if st[4] == 1 and st[3] <= (now - 2 * DAY) * 1e9:
                files, _, _ = inventory(d)
                if digest(read(probe)) in files.values():
                    plans.append((None, [(probe, st)]))
        parts = sorted(d.glob('part[0-9]*'), key=lambda p: (len(p.name), p.name))
        if activated > now - 2 * DAY or not 2 <= len(parts) <= 64:
            continue
        if any(p.name != f'part{i}' for i, p in enumerate(parts)):
            continue
        stamps = [(p, stamp(p)) for p in parts]
        if not all(st[4] == 1 and st[3] <= (now - 2 * DAY) * 1e9 for _, st in stamps):
            continue
        if parts_match(d, stamps):
            plans.append((None, stamps))

    guard()
    print('planned groups:', len(plans), flush=True)
    if not apply:
        return len(plans)
    deleted = 0
    removed_links = {}
    for start in range(0, len(plans), 250):
        guard()
        busy = open_files()
        guard()
        for name, group in plans[start:start + 250]:
            if any(str(p) in busy or stamp(p) != (*st[:4], st[4] - removed_links.get(st[:2], 0))
                   for p, st in group):
                continue
            if name is None:
                path = group[0][0]
                if path.name == 'package.tar' and not redundant_upload(path.parent):
                    continue
                if path.name == 'part0' and not parts_match(path.parent, group):
                    continue
            if name is not None:
                require(name not in protected, 'protected asset')
            for p, st in group:
                p.unlink()
                removed_links[st[:2]] = removed_links.get(st[:2], 0) + 1
            deleted += 1
        time.sleep(0.1)
    guard()
    print('removed groups:', deleted, flush=True)
    return deleted


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--apply', action='store_true')
    args = parser.parse_args()
    os.umask(0o077)
    with (P / 'retention/lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        run(P, V, online, ANCHOR, args.apply, baseline=BASE_INVENTORY,
            legacy=LEGACY, legacy_hash=LEGACY_HASH, catalog_name=CATALOG)
