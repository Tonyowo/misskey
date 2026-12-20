# SPDX-FileCopyrightText: syuilo and misskey-project
# SPDX-License-Identifier: AGPL-3.0-only

"""Pack a clean Vite build against the confirmed live inventory, without touching production."""
import argparse
import io
import os
import json
from pathlib import Path
import re
import tarfile
import tempfile

import retention as r


def pack(build, candidate, previous, output):
    old = json.loads(r.read(candidate / 'old.json'))
    new, _, _ = r.inventory(candidate.parent)
    before = r.read(previous)
    after = r.read(candidate / 'manifest.json')
    r.require(r.digest(before) == old['manifest.json'], 'stale base manifest')
    r.require(r.read(build / 'manifest.json') == after, 'wrong build')
    paths = sorted(k for k in new if k != 'manifest.json')
    unchanged = True
    members = []
    for name in paths:
        value = new[name]
        if value is True:
            r.check(build / name)
        else:
            r.require(r.digest(r.read(build / name)) == value, 'build digest mismatch')
        if name in old:
            r.require(old[name] == value, 'immutable URL collision')
        else:
            unchanged = False
            if value is not True:
                members.append(name)
            else:
                r.require(r.base(name) not in old, 'missing compression for reused URL')
    if unchanged and json.loads(before) == json.loads(after) and old.keys() == new.keys():
        print('no frontend change')
        return None
    r.require(old['manifest.json'] != new['manifest.json'], 'unchanged manifest, different inventory')
    sources = {}
    aliases = 0
    with tempfile.NamedTemporaryFile(dir=output.parent) as tmp:
        with tarfile.open(fileobj=tmp, mode='w:xz', preset=3) as archive:
            for name in sorted(members, key=lambda k: (Path(k).name, k)):
                item = tarfile.TarInfo(name)
                item.mode = 0o600
                sha = new[name]
                if sha in sources and re.fullmatch(r'[\w-]+/[\w-]+\.(js|css)', name):
                    item.type = tarfile.LNKTYPE
                    item.linkname = sources[sha]
                    archive.addfile(item)
                    aliases += 1
                else:
                    data = r.read(build / name)
                    r.require(r.digest(data) == sha, 'build changed')
                    item.size = len(data)
                    archive.addfile(item, io.BytesIO(data))
                    if re.fullmatch(r'[\w-]+/[\w-]+\.(js|css)', name):
                        sources[sha] = name
        tmp.flush()
        os.link(tmp.name, output)
    print('new paths', len(members), 'stored', len(members) - aliases, 'aliases', aliases)
    return len(members), aliases


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('build', type=Path)
    parser.add_argument('release', type=Path)
    args = parser.parse_args()
    root = args.release.resolve()
    r.require(not (root / 'new.xz').exists(), 'use a fresh release directory')
    pack(args.build.resolve(), root / 'candidate', root / 'previous-manifest.json', root / 'new.xz')
