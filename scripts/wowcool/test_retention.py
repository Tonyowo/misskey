# SPDX-FileCopyrightText: syuilo and misskey-project
# SPDX-License-Identifier: AGPL-3.0-only

import io
import json
import os
import tarfile
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

import retention as r


class Retention(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.p = Path(tmp.name).resolve()
        self.v = self.p / 'vite'
        self.state = self.p / 'retention'
        self.state.mkdir()
        (self.v / 'scripts').mkdir(parents=True)
        self.now = time.time() + 8 * r.DAY
        self.releases = []
        self.shared = 'scripts/shared.js'
        self.old = 'scripts/v0.js'
        for n in range(4):
            d = self.p / str(n)
            self.releases.append(d)
            c = d / 'candidate'
            (c / 'scripts').mkdir(parents=True)
            if n:
                (d / 'previous-manifest.json').write_bytes(manifest)
            else:
                (d / 'previous-manifest.json').write_bytes(b'base')
            name = f'scripts/v{n}.js'
            manifest = json.dumps({'src/_boot_.ts': {'file': name}}).encode()
            if not n:
                self.anchor = r.digest(manifest)
            (c / 'manifest.json').write_bytes(manifest)
            m = {'manifest.json': r.digest(manifest)}
            with tarfile.open(d / 'new.xz', 'w:xz') as tar:
                for key in [name, self.shared]:
                    data = key.encode()
                    m[key] = r.digest(data)
                    m[key + '.gz'] = True
                    if not (self.v / key).exists():
                        (c / key).write_bytes(data)
                        os.link(c / key, self.v / key)
                        (self.v / (key + '.gz')).write_bytes(b'gz')
                        tar.add(c / key, key)
            (c / 'new.json').write_text(json.dumps(m))
            log = d / 'activation.log'
            log.write_text('switched\nActiveState=active\n')
            t = self.now - (4 - n) * r.DAY
            os.utime(log, (t, t))
        (self.v / 'manifest.json').write_bytes(manifest)
        self.assertEqual(self.collect(days=1), 0)

    def collect(self, days=35, apply=True, live=lambda _: 123):
        return r.run(self.p, self.v, live, self.anchor, apply, self.now + days * r.DAY)

    def test_boundary_shared_and_idempotent(self):
        self.assertEqual(self.collect(days=3.99), 0)
        self.assertEqual(self.collect(days=4, apply=False), 1)
        self.assertTrue((self.v / self.old).exists())
        self.assertEqual(self.collect(), 1)
        self.assertEqual(self.collect(), 0)
        self.assertFalse((self.v / self.old).exists())
        self.assertFalse((self.v / (self.old + '.gz')).exists())
        self.assertFalse((self.p / '0/candidate' / self.old).exists())
        for key in [self.shared, 'scripts/v1.js', 'scripts/v2.js', 'scripts/v3.js']:
            self.assertTrue((self.v / key).is_file())
            self.assertTrue((self.v / (key + '.gz')).is_file())
        self.assertTrue((self.p / '0/new.xz').is_file())

    def test_new_root_requires_two_activations_and_verified_baseline(self):
        def prepare(first):
            source = self.releases[first - 1] / 'candidate/new.json'
            data = source.read_bytes()
            (self.releases[first] / 'candidate/old.json').write_bytes(data)
            legacy = [str(i) for i in range(first)]
            listing = ''.join(f'{r.digest((self.p / n / "candidate/new.json").read_bytes())}  {n}/candidate/new.json\n'
                              for n in legacy)
            anchor = r.digest((self.releases[first] / 'candidate/manifest.json').read_bytes())
            return lambda: r.run(self.p, self.v, lambda _: 123, anchor, True, self.now,
                                 baseline=r.digest(data), legacy=legacy, legacy_hash=r.digest(listing.encode()),
                                 catalog_name='generation.json')

        with self.assertRaisesRegex(RuntimeError, 'rollback'):
            prepare(3)()
        collect = prepare(2)
        self.assertEqual(collect(), 0)
        self.assertEqual(set(json.loads((self.state / 'generation.json').read_text())), {'2', '3'})
        self.assertTrue((self.v / self.old).exists())
        (self.v / 'scripts/v1.js').write_bytes(b'broken')
        with self.assertRaisesRegex(RuntimeError, 'baseline file'):
            collect()
        (self.p / '0/candidate/new.json').write_text('{}')
        with self.assertRaisesRegex(RuntimeError, 'legacy inventory'):
            collect()

    def test_busy_and_unknown_links(self):
        with patch.object(r, 'open_files', return_value={str(self.v / self.old)}):
            self.assertEqual(self.collect(), 0)
        os.link(self.v / self.old, self.p / 'extra')
        self.assertEqual(self.collect(), 0)

    @unittest.skipUnless(Path('/proc/self/fd').exists(), 'Linux procfs')
    def test_real_open_file(self):
        with (self.v / self.old).open('rb') as active:
            self.assertEqual(self.collect(), 0)
            self.assertTrue(active.read())
        self.assertEqual(self.collect(), 1)

    def test_missing_backup(self):
        (self.p / '0/new.xz').unlink()
        with self.assertRaises(FileNotFoundError):
            self.collect()
        self.assertTrue((self.v / self.old).exists())

    def test_live_change(self):
        with self.assertRaises(RuntimeError):
            self.collect(live=unittest.mock.Mock(side_effect=[123, 123, 456]))
        self.assertTrue((self.v / self.old).exists())

    def test_rollback_corruption(self):
        (self.v / 'scripts/v1.js').write_bytes(b'broken')
        with self.assertRaises(RuntimeError):
            self.collect()
        self.assertTrue((self.v / self.old).exists())

    def test_catalog_mismatch(self):
        path = self.p / '1/candidate/new.json'
        path.write_bytes(path.read_bytes() + b'\n')
        with self.assertRaises(RuntimeError):
            self.collect()

    def test_unactivated_candidate(self):
        import shutil
        shutil.copytree(self.p / '0/candidate', self.p / 'staging/candidate')
        self.assertEqual(self.collect(), 0)

    def test_symlink(self):
        target = self.p / 'precious'
        target.write_bytes(b'data')
        link = self.v / self.old
        link.unlink()
        link.symlink_to(target)
        with self.assertRaises(RuntimeError):
            self.collect()
        self.assertEqual(target.read_bytes(), b'data')

    def test_sharing_and_expiry(self):
        import compact
        d = self.releases[0]
        c = d / 'candidate'
        extra = 'scripts/alias.js'
        data = json.loads((c / 'new.json').read_bytes())
        for k in (extra, extra + '.gz'):
            data[k] = data[self.old + k[len(extra):]]
        (c / 'new.json').write_text(json.dumps(data))
        (c / extra).write_bytes((c / self.old).read_bytes())
        os.link(c / extra, self.v / extra)
        (self.v / (extra + '.gz')).write_bytes(b'gz')
        with tarfile.open(d / 'new.xz', 'w:xz') as tar:
            for name in (self.old, self.shared, extra):
                tar.add(c / name, name)
        (self.state / 'catalog.json').unlink()
        self.assertEqual(self.collect(days=1), 0)
        args = (d, self.v, self.state, lambda: None)
        self.assertEqual(compact.compact(*args), 2)
        self.assertFalse(os.path.samefile(self.v / self.old, self.v / extra))
        self.assertEqual(compact.compact(*args, apply=True), 2)
        self.assertEqual(compact.compact(*args, apply=True), 0)
        self.assertEqual((self.v / extra).stat().st_nlink, 4)
        self.assertEqual(self.collect(), 2)
        self.assertFalse((self.v / extra).exists())
        self.assertTrue((self.v / self.shared).exists())

    def test_unknown_link(self):
        os.link(self.v / self.old, self.p / 'unknown')
        self.assertEqual(self.collect(), 0)

    def test_pause(self):
        (self.state / 'PAUSE').touch()
        with self.assertRaises(RuntimeError):
            self.collect()

    def test_transient_and_persistent_read_denial(self):
        with patch.object(r.time, 'sleep'), patch.object(r, 'scan_open_files', side_effect=[PermissionError, {'busy'}]):
            self.assertEqual(r.open_files(), {'busy'})
        with patch.object(r.time, 'sleep'), patch.object(r, 'scan_open_files', side_effect=PermissionError):
            with self.assertRaises(PermissionError):
                self.collect()
        self.assertTrue((self.v / self.old).exists())

    def test_source_parts_and_gap(self):
        for d in self.releases[1:3]:
            (d / 'source.tar.gz').write_bytes(b'abcdef')
            for i, char in enumerate(b'abcdef'):
                (d / f'part{i}').write_bytes(bytes([char]))
        (self.p / '1/part4').unlink()
        self.assertEqual(self.collect(days=3), 1)
        self.assertTrue((self.p / '1/part0').exists())
        self.assertFalse((self.p / '2/part0').exists())
        self.assertEqual((self.p / '2/source.tar.gz').read_bytes(), b'abcdef')

    def test_transport_only_after_expiry_and_complete_comparison(self):
        for d in self.releases[:2]:
            (d / 'candidate/old.json').write_text('{}')
            (d / 'runtime.tgz').write_bytes(b'backend')
            (d / 'CHECKSUMS').write_text(''.join(
                f'{r.digest((d / k).read_bytes())}  {k}\n' for k in sorted(r.UPLOAD_FILES)))
            with tarfile.open(d / 'package.tar', 'w') as tar:
                for k in r.UPLOAD_FILES | {'CHECKSUMS'}:
                    tar.add(d / k, k)
        d = self.releases[0]
        self.assertTrue(r.redundant_upload(d))
        other = self.releases[1]
        with (other / 'package.tar').open('ab') as f:
            f.write(b'unknown')
        self.assertFalse(r.redundant_upload(other))
        self.assertEqual(self.collect(days=3), 0)
        (d / 'runtime.tgz').write_bytes(b'changed')
        self.assertFalse(r.redundant_upload(d))
        self.assertEqual(self.collect(), 1)
        self.assertTrue((d / 'package.tar').exists())
        (d / 'runtime.tgz').write_bytes(b'backend')
        with patch.object(r, 'open_files', return_value={str(d / 'package.tar')}):
            self.assertEqual(self.collect(), 0)
        self.assertEqual(self.collect(), 1)
        self.assertFalse((d / 'package.tar').exists())
        self.assertTrue((self.releases[1] / 'package.tar').exists())
        self.assertTrue(all((d / k).is_file() for k in r.UPLOAD_FILES))

    def test_parts_require_equal_archive(self):
        for d in self.releases[1:3]:
            data = (d / 'new.xz').read_bytes()
            for n in range(4):
                part = d / f'part{n}'
                part.write_bytes(data[n*10:(n+1)*10] if n < 3 else data[30:])
        (self.p / '1/part2').write_bytes(b'wrong')
        self.assertEqual(self.collect(days=3), 1)
        self.assertTrue((self.p / '1/part2').exists())
        self.assertFalse((self.p / '2/part2').exists())
        self.assertTrue((self.p / '2/new.xz').exists())


if __name__ == '__main__':
    with unittest.mock.patch('sys.stdout', new_callable=io.StringIO):
        unittest.main()
