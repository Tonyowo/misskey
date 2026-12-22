# SPDX-FileCopyrightText: syuilo and misskey-project
# SPDX-License-Identifier: AGPL-3.0-only

import hashlib
from pathlib import Path
import subprocess
import tempfile
import unittest

import backup_retention as policy


class BackupTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.paths = []
        for date in list(range(1, 9)) + [9] * 8:
            p = self.root / f'202612{date:02}T10{len(self.paths):02}00Z'
            p.mkdir()
            self.paths.append(p)
            (p / 'units').mkdir()
            (p / '.rc2-managed').touch()
            (p / 'check.log').touch()
            sums = []
            for name in ['db.dump', 'runtime.tar.gz', 'redis.rdb', 'old-code']:
                (p / name).write_bytes(b'ok')
                sums.append(hashlib.sha256(b'ok').hexdigest() + '  ' + name)
            (p / 'SHA256SUMS').write_text('\n'.join(sums) + '\n')

    def test_days_pins_unmanaged_and_dry_run(self):
        (self.paths[0] / '.keep').touch()
        (self.paths[1] / '.rc2-managed').unlink()
        policy.run(self.root)
        self.assertEqual(len(list(self.root.iterdir())), 16)
        self.assertEqual(policy.plan(self.root)[1], self.paths[8:-2])
        policy.run(self.root, True)
        self.assertTrue(all(p.exists() for p in self.paths[:8] + self.paths[-2:]))

    def test_only_two_latest_upgrade_markers_are_pinned(self):
        for p in self.paths[:3]:
            (p / '.upgrade').touch()
        self.assertEqual(policy.plan(self.root)[1], [self.paths[0]] + self.paths[8:-2])
        policy.run(self.root, True)
        self.assertFalse(self.paths[0].exists())
        self.assertTrue(all(p.exists() for p in self.paths[1:8] + self.paths[-2:]))

    def test_burst_pins_and_upgrades(self):
        for p in self.paths[8:11]:
            (p / '.upgrade').touch()
        (self.paths[11] / '.keep').touch()
        policy.run(self.root, True)
        self.assertEqual(sorted(self.root.iterdir()), self.paths[2:8] + self.paths[9:12] + self.paths[-2:])

    def test_bad_checksum_stops_rotation(self):
        (self.paths[-1] / 'db.dump').write_bytes(b'bad')
        with self.assertRaises(subprocess.CalledProcessError):
            policy.run(self.root, True)
        self.assertTrue(all(p.exists() for p in self.paths))

    def test_extra_files_and_pause(self):
        (self.root / 'PAUSE').touch()
        policy.run(self.root, True)
        (self.root / 'PAUSE').unlink()
        (self.paths[1] / 'extra').touch()
        with self.assertRaises(RuntimeError):
            policy.run(self.root, True)
        self.assertTrue(all(p.exists() for p in self.paths))
