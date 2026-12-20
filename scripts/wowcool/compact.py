# SPDX-FileCopyrightText: syuilo and misskey-project
# SPDX-License-Identifier: AGPL-3.0-only

"""Coalesce immutable, byte-identical files within one activated delta."""
import argparse
from collections import defaultdict
import fcntl
import json
import os
import re
import time

import retention as r


def variants(files):
    groups = defaultdict(list)
    for name, sha in files.items():
        if re.fullmatch(r'[\w-]+/[\w-]+\.(js|css)', name):
            groups[sha].append(name)
    return groups


def compact(directory, vite, state, guard, apply=False):
    files, _, fingerprint = r.inventory(directory)
    candidate = directory / 'candidate'
    count = size = 0
    temp = state / 'coalesce.tmp'
    guard()
    if os.path.lexists(temp):
        raise RuntimeError('inspect interrupted hard link')
    for sha, names in variants(files).items():
        if len(names) < 2:
            continue
        sources = {}
        for name in sorted(names):
            copy, live = candidate / name, vite / name
            if not copy.exists() or not live.exists():
                continue
            for ext in ('', '.gz', '.br'):
                target = vite / (name + ext)
                if name + ext not in files or not target.exists():
                    continue
                data = r.read(target)
                if not ext:
                    r.require(r.digest(data) == sha and r.read(copy) == data, 'raw mismatch')
                # Sidecar inventories only assert existence. Compare actual bytes.
                info = r.check(target)
                key = (ext, r.digest(data), info.st_mode, info.st_gid)
                if key not in sources:
                    if ext or os.path.samefile(copy, target):
                        sources[key] = (target, data)
                    continue
                source, original = sources[key]
                r.require(original == data, 'content mismatch')
                paths = [target] if ext else [copy, target]
                remaining = [p for p in paths if not os.path.samefile(source, p)]
                if not remaining:
                    continue
                st = r.stamp(remaining[0])
                if st[4] != len(remaining) or any(r.stamp(p) != st for p in remaining):
                    continue
                if count % 250 == 0:
                    guard()
                    if apply:
                        time.sleep(0.08)
                size += info.st_blocks * 512
                count += 1
                if apply:
                    for p in remaining:
                        r.require(r.stamp(p)[:4] == st[:4] and r.read(source) == r.read(p),
                                  'changed before replacement')
                        os.link(source, temp)
                        try:
                            os.replace(temp, p)
                        finally:
                            temp.unlink(missing_ok=True)
                    r.require(all(r.read(p) == original for p in paths), 'verification failed')
    guard()
    r.require(r.inventory(directory)[2] == fingerprint, 'inventory changed')
    print('shared' if apply else 'shareable', count, 'bytes', size, flush=True)
    return count


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--apply', action='store_true')
    parser.add_argument('--limit', type=int, default=1)
    args = parser.parse_args()
    state = r.P / 'retention'
    os.umask(0o077)
    with (state / 'lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        catalog = json.loads(r.read(state / r.CATALOG))
        snapshot = r.indexes(r.P)
        manifest = r.read(r.V / 'manifest.json')
        entry = json.loads(manifest)['src/_boot_.ts']['file']
        pid = r.online(entry)

        def guard():
            r.require(not (state / 'PAUSE').exists() and r.read(r.V / 'manifest.json') == manifest
                      and r.online(entry) == pid, 'paused or live version changed')

        left = args.limit
        for name, identity in sorted(catalog.items(), key=lambda item: -item[1][-1]):
            if left <= 0:
                break
            r.require(re.fullmatch(r'[\w.-]+', name) and name not in ('.', '..') and name not in r.LEGACY, 'bad release')
            directory = r.P / name
            marker = state / ('shared-' + identity[0])
            if marker.exists() or identity[3] < (time.time() - r.GRACE) * 1e9:
                continue
            files, _, fingerprint = r.inventory(directory)
            log = directory / 'activation.log'
            r.require(identity == [fingerprint, r.digest(r.read(directory / 'previous-manifest.json')),
                                   files['manifest.json'], log.stat().st_mtime_ns]
                      and snapshot == r.indexes(r.P), 'release changed')
            print(name, flush=True)
            compact(directory, r.V, state, guard, args.apply)
            if args.apply:
                marker.touch(exist_ok=False)
            left -= 1


if __name__ == '__main__':
    main()
