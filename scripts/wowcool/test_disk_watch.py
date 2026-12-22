# SPDX-FileCopyrightText: syuilo and misskey-project
# SPDX-License-Identifier: AGPL-3.0-only

import unittest
from disk_watch import warnings, HOUR


class WatchTests(unittest.TestCase):
    def test_capacity_and_staleness(self):
        row = dict(time=25 * HOUR, free=9000, inode_pct=48, guard=True,
                   backup=True, cleanup=True, limited=True)
        self.assertEqual(warnings(row, []), [])
        self.assertEqual(warnings(row, [dict(time=HOUR, free=11000),
                                        dict(time=24 * HOUR, free=9600)]),
                         ['growth-1h', 'growth-24h'])
        row.update(free=5000, inode_pct=10, guard=False, backup=False, cleanup=False, limited=False)
        self.assertEqual(warnings(row, [dict(time=20 * HOUR, free=20000)]),
                         ['low-space', 'low-inodes', 'guard', 'backup', 'cleanup', 'limited'])
