# SPDX-FileCopyrightText: syuilo and misskey-project
# SPDX-License-Identifier: AGPL-3.0-only

import json
from pathlib import Path
import tarfile
import tempfile
import unittest

import pack_delta
import retention as r


class Delta(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        self.prev = self.root / 'previous-manifest.json'
        self.prev.write_bytes(b'{}')
        self.c = self.root / 'candidate'
        self.c.mkdir()
        self.build = self.root / 'build'
        self.build.mkdir()
        self.out = self.root / 'new.xz'
        manifest = json.dumps({'src/_boot_.ts': {'file': 'scripts/a.js'}}).encode()
        (self.c / 'manifest.json').write_bytes(manifest)
        (self.build / 'manifest.json').write_bytes(manifest)
        self.new = {'manifest.json': r.digest(manifest)}
        for name in ('scripts/a.js', 'en/a.js', 'ja/a.js'):
            p = self.build / name
            p.parent.mkdir()
            p.write_bytes(b'ja' if name.startswith('ja/') else b'common')
            self.new[name] = r.digest(p.read_bytes())
        (self.c / 'new.json').write_text(json.dumps(self.new))

    def pack(self, base):
        (self.c / 'old.json').write_text(json.dumps(dict(base, **{'manifest.json': r.digest(self.prev.read_bytes())})))
        return pack_delta.pack(self.build, self.c, self.prev, self.out)

    def test_verified_links_and_distinct_language(self):
        self.assertEqual(self.pack({}), (3, 1))
        with tarfile.open(self.out) as archive:
            self.assertTrue(archive.getmember('scripts/a.js').islnk())
        self.assertEqual(r.archive_hashes(self.root), {k: v for k, v in self.new.items() if k.endswith('.js')})

    def test_reordered_equivalent_manifest(self):
        self.prev.write_text(json.dumps(json.loads((self.c / 'manifest.json').read_bytes()), indent=2))
        self.assertIsNone(self.pack(self.new))
        self.assertFalse(self.out.exists())

    def test_collision(self):
        with self.assertRaises(RuntimeError):
            self.pack({'scripts/a.js': 'other'})
        self.assertFalse(self.out.exists())
